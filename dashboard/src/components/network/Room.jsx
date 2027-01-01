import React, { useState } from "react";
import {
  Link,
  useNavigate,
  useOutletContext,
  useParams,
} from "react-router-dom";
import { networkAPI } from "../../api/client";
import useLoad from "../../hooks/useLoad";
import { ROOM_KINDS } from "../../lib/network";
import { ErrorState, LoadingState } from "../AsyncState";
import {
  Field,
  PersonLine,
  PersonName,
  Problem,
  RecordList,
  Time,
  useAction,
  Words,
  WriteBox,
} from "./parts";
import PickPeople from "./PickPeople";

function AnswerForm({ room, reload }) {
  const [text, setText] = useState("");
  const [sure, setSure] = useState(50);
  const { busy, error, run } = useAction(reload);
  const others = room.answered.length;
  return (
    <form
      className="panel p-5 sm:p-6"
      onSubmit={(event) => {
        event.preventDefault();
        run(() => networkAPI.post(`/rooms/${room.id}/answer`, { text, sure }));
      }}
    >
      <Field
        label="Your answer"
        hint={
          room.open
            ? "You read the others first, so your answer will say that."
            : others
              ? `${others} ${others === 1 ? "person" : "people"} answered. You see their answers after you send yours.`
              : "Nobody answered yet."
        }
      >
        <textarea
          className="field min-h-32 resize-y"
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={8000}
          required
        />
      </Field>
      <label className="mt-4 flex flex-wrap items-center gap-3">
        <span>How sure are you?</span>
        <input
          type="range"
          min="0"
          max="100"
          step="5"
          value={sure}
          onChange={(event) => setSure(Number(event.target.value))}
          className="min-w-40 flex-1 accent-[var(--ink)]"
        />
        <output className="w-12 text-right">{sure}%</output>
      </label>
      <Problem text={error} />
      <div className="mt-4 flex flex-wrap gap-2">
        <button className="btn-primary" disabled={busy || !text.trim()}>
          Send answer
        </button>
        {!room.open && others > 0 && <ReadFirst room={room} reload={reload} />}
      </div>
    </form>
  );
}

function ReadFirst({ room, reload }) {
  const { busy, error, run } = useAction(reload);
  return (
    <>
      <button
        type="button"
        className="btn-secondary"
        disabled={busy}
        title="You can still answer later, but it will show that you read the others first"
        onClick={() => run(() => networkAPI.post(`/rooms/${room.id}/read`))}
      >
        Just read
      </button>
      <Problem text={error} />
    </>
  );
}

function Answer({ answer, mine, room, reload }) {
  const [reason, setReason] = useState("");
  return (
    <li className="panel p-5">
      <Words>{answer.text}</Words>
      {answer.changes.map((change) => (
        <div key={change.at} className="mt-4 border-l-2 border-brass pl-4">
          <p className="text-sm text-muted">
            Changed their mind <Time at={change.at} />
          </p>
          <Words>{change.text}</Words>
          <Words className="mt-1 text-muted">Why: {change.reason}</Words>
        </div>
      ))}
      <p className="mt-4 text-sm text-muted">
        <PersonLine person={answer.person} />
        <br />
        {answer.sure}% sure,{" "}
        {answer.blind
          ? "answered before seeing the others"
          : "answered after reading the others"}
      </p>
      {mine && (
        <div className="mt-4">
          <WriteBox
            button="I changed my mind"
            label="Your new answer"
            hint="The old one stays visible."
            send="Save new answer"
            onSend={async (text) => {
              await networkAPI.post(`/rooms/${room.id}/change`, {
                text,
                reason,
              });
              setReason("");
              reload();
            }}
          >
            <div className="mt-3">
              <Field label="What changed it?">
                <input
                  className="field"
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  maxLength={2000}
                  required
                />
              </Field>
            </div>
          </WriteBox>
        </div>
      )}
    </li>
  );
}

function Message({ message, canHide, room, reload }) {
  return (
    <li className="border-t border-line py-3.5 first:border-0">
      <p className="flex items-baseline justify-between gap-4">
        <PersonName person={message.person} />
        <Time at={message.at} />
      </p>
      {message.hidden_by ? (
        <p className="text-muted">
          {message.hidden_by.name} took this message away:{" "}
          {message.hidden_reason}
        </p>
      ) : (
        <Words>{message.text}</Words>
      )}
      {canHide && !message.hidden_by && (
        <div className="net-quiet mt-1">
          <WriteBox
            button="Take away"
            label="Why?"
            hint="Everyone in the room sees your name and this reason."
            send="Take it away"
            minLength={10}
            onSend={async (reason) => {
              await networkAPI.post(
                `/rooms/${room.id}/messages/${message.id}/hide`,
                { reason },
              );
              reload();
            }}
          />
        </div>
      )}
    </li>
  );
}

function Invite({ room, reload }) {
  const { error, run } = useAction(reload);
  return (
    <div className="mt-4">
      <PickPeople
        picked={[]}
        onChange={([person]) =>
          run(() =>
            networkAPI.post(`/rooms/${room.id}/invite`, { person: person.id }),
          )
        }
      />
      <Problem text={error} />
    </div>
  );
}

export default function Room() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { me } = useOutletContext();
  const {
    data: room,
    error,
    reload,
  } = useLoad(() => networkAPI.get(`/rooms/${id}`), 5000);
  const join = useAction(reload);
  if (error && !room) return <ErrorState message={error} onRetry={reload} />;
  if (!room) return <LoadingState label="Opening the room" />;

  const inside = room.my_state === "joined";
  const isMe = (person) => person.id === me.person.id;
  const answered = room.answered.includes(me.person.id);
  const full =
    room.size && room.people.length + room.invited.length >= room.size;
  const canInvite =
    inside && !full && (room.kind !== "invited" || room.i_opened_it);

  return (
    <>
      <header className="mb-8">
        <p className="text-sm text-muted">
          {ROOM_KINDS[room.kind][0]} room in {room.field}
        </p>
        <h1 className="page-title mt-1 break-words">{room.title}</h1>
        {room.question && (
          <Words className="mt-3 max-w-3xl text-[19px] leading-snug">
            {room.question}
          </Words>
        )}
      </header>
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_270px]">
        <div className="grid min-w-0 content-start gap-8">
          {!inside && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                className="btn-primary"
                disabled={join.busy}
                onClick={() =>
                  join.run(() => networkAPI.post(`/rooms/${id}/join`))
                }
              >
                Join room
              </button>
              {room.kind === "public" && !room.open && (
                <ReadFirst room={room} reload={reload} />
              )}
              <Problem text={join.error} />
            </div>
          )}
          {inside && room.question && !answered && (
            <AnswerForm room={room} reload={reload} />
          )}
          {room.open && (
            <>
              {room.answers.length > 0 && (
                <section>
                  <h2 className="section-title mb-3">Answers</h2>
                  <ul className="grid gap-3">
                    {room.answers.map((answer) => (
                      <Answer
                        key={answer.person.id}
                        answer={answer}
                        mine={inside && isMe(answer.person)}
                        room={room}
                        reload={reload}
                      />
                    ))}
                  </ul>
                </section>
              )}
              <section>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                  <h2 className="section-title">Drafts and records</h2>
                  {inside && (
                    <Link
                      to={`/network/records/new?room=${id}`}
                      className="btn-secondary"
                    >
                      Write a draft
                    </Link>
                  )}
                </div>
                {room.records.length ? (
                  <RecordList records={room.records} />
                ) : (
                  <p className="text-muted">
                    Write down what you think is true. Then the seven judges can
                    question it.
                  </p>
                )}
              </section>
              <section>
                <h2 className="section-title mb-2">Discussion</h2>
                {!room.messages.length && (
                  <p className="text-muted">Nobody said anything yet.</p>
                )}
                <ul>
                  {room.messages.map((message) => (
                    <Message
                      key={message.id}
                      message={message}
                      canHide={room.i_opened_it && !isMe(message.person)}
                      room={room}
                      reload={reload}
                    />
                  ))}
                </ul>
                {inside && (
                  <div className="mt-4">
                    <WriteBox
                      open
                      label="Write a message"
                      send="Send"
                      onSend={async (text) => {
                        await networkAPI.post(`/rooms/${id}/messages`, {
                          text,
                        });
                        reload();
                      }}
                    />
                  </div>
                )}
              </section>
            </>
          )}
        </div>
        <aside className="grid content-start gap-7">
          <section>
            <h2 className="section-title mb-2">Opened by</h2>
            <PersonLine person={room.opened_by} />
            {room.opened_by.bio && (
              <p className="mt-1 text-sm text-muted">{room.opened_by.bio}</p>
            )}
          </section>
          <section>
            <h2 className="section-title mb-2">In this room</h2>
            <ul className="grid gap-2">
              {room.people.map((person) => (
                <li key={person.id}>
                  <PersonLine person={person} />
                  {room.question && (
                    <span className="block text-sm text-muted">
                      {room.answered.includes(person.id)
                        ? "Answered"
                        : "Hasn't answered"}
                    </span>
                  )}
                </li>
              ))}
              {room.invited.map((person) => (
                <li key={person.id} className="text-muted">
                  {person.name}, invited
                </li>
              ))}
            </ul>
            {canInvite && room.kind !== "solo" && (
              <Invite room={room} reload={reload} />
            )}
          </section>
          <p className="text-sm text-muted">
            This room is stored on this server only.
          </p>
          {inside && !room.i_opened_it && (
            <button
              className="btn-danger w-fit"
              onClick={() =>
                join.run(
                  () => networkAPI.post(`/rooms/${id}/leave`),
                  () => navigate("/network/rooms"),
                )
              }
            >
              Leave room
            </button>
          )}
        </aside>
      </div>
    </>
  );
}
