import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { api } from '../api/client';
import { useLoad } from '../hooks';
import { Button, Dot, Field, Loading, Screen, Text, VoteList } from '../ui';
import SeatArc from '../ui/SeatArc';
import { useTheme } from '../useTheme';
import {
  DECISIONS,
  ENDINGS,
  HOLDS_UP,
  niceName,
  objectionText,
  stepNumber,
  REVIEW_STEPS,
  whereText,
} from '../words';

const JUDGES = [
  'Critic',
  'Security',
  'Alignment',
  'Constraint',
  'Evaluator',
  'Documentation',
  'AschPrime',
];

/** Sends one step and keeps its error. */
function useStep(id, done) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const send = async (step, body) => {
    setBusy(true);
    setError('');
    try {
      await api.reviewStep(id, step, body);
      await done(step);
    } catch (problem) {
      setError(problem.message);
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, send };
}

function Choice({ label, options, value, onChange }) {
  const { colors, styles } = useTheme();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={styles.choices}
    >
      {Object.entries(options).map(([id, text]) => (
        <Pressable
          key={id}
          accessibilityRole="radio"
          accessibilityState={{ checked: value === id }}
          aria-checked={value === id}
          onPress={() => onChange(id)}
          style={[
            styles.choice,
            value === id && { backgroundColor: colors.ink },
          ]}
        >
          <Text style={value === id && { color: colors.deep }}>{text}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const Box = ({ label, ...props }) => (
  <View style={{ gap: 6 }}>
    <Text kind="bold">{label}</Text>
    <Field accessibilityLabel={label} multiline {...props} />
  </View>
);

function CheckForm({ college, step }) {
  const [holdsUp, setHoldsUp] = useState('');
  const [text, setText] = useState('');
  const [objection, setObjection] = useState('');
  const missing =
    !holdsUp ||
    text.trim().length < 10 ||
    (holdsUp === 'no' && !objection.trim());
  return (
    <>
      <Text kind="heading">Your check for {college}</Text>
      <Text kind="muted">
        You see what the others wrote when all three are done. You can't change
        yours after you send it.
      </Text>
      <Text kind="bold">Does it hold up?</Text>
      <Choice
        label="Does it hold up?"
        options={Object.fromEntries(
          Object.entries(HOLDS_UP).map(([id, { label }]) => [id, label]),
        )}
        value={holdsUp}
        onChange={setHoldsUp}
      />
      <Box
        label="What did you check, and what did you find?"
        value={text}
        onChangeText={setText}
        maxLength={8000}
      />
      <Box
        label={
          holdsUp === 'no' ? 'Your objection' : 'Objection, if you have one'
        }
        value={objection}
        onChangeText={setObjection}
        maxLength={4000}
      />
      <Text kind="small">
        Nobody can remove an objection, and every judge has to answer it.
      </Text>
      <Button
        title="Send my check"
        disabled={step.busy || missing}
        onPress={() =>
          step.send('check', { college, holds_up: holdsUp, text, objection })
        }
      />
      <Button
        title="I can't do this one"
        kind="secondary"
        disabled={step.busy}
        onPress={() => step.send('decline', { college })}
      />
    </>
  );
}

function SummaryForm({ step }) {
  const [agree, setAgree] = useState('');
  const [disagree, setDisagree] = useState('');
  return (
    <>
      <Text kind="heading">Sum up the checks</Text>
      <Text kind="muted">
        You're the president. The judges get every objection as it was written.
      </Text>
      <Box
        label="What do the colleges agree on?"
        value={agree}
        onChangeText={setAgree}
        maxLength={8000}
      />
      <Box
        label="What do they disagree on?"
        placeholder="Write nothing if they don't"
        value={disagree}
        onChangeText={setDisagree}
        maxLength={8000}
      />
      <Button
        title="Send it to the judges"
        disabled={step.busy || !agree.trim() || !disagree.trim()}
        onPress={() => step.send('summary', { agree, disagree })}
      />
    </>
  );
}

function DecideForm({ step }) {
  const [decision, setDecision] = useState('');
  const [reason, setReason] = useState('');
  return (
    <>
      <Text kind="heading">You decide</Text>
      <Text kind="muted">
        The judges only give advice. Read the objections first.
      </Text>
      <Choice
        label="Your decision"
        options={DECISIONS}
        value={decision}
        onChange={setDecision}
      />
      <Box
        label="Why?"
        value={reason}
        onChangeText={setReason}
        maxLength={4000}
      />
      <Button
        title="Save my decision"
        disabled={step.busy || !decision || reason.trim().length < 3}
        onPress={() => step.send('decide', { decision, reason })}
      />
    </>
  );
}

function YourStep({ todo, step }) {
  const { colors, styles } = useTheme();
  const forms = {
    check: <CheckForm college={todo.college} step={step} />,
    president: <SummaryForm step={step} />,
    decide: <DecideForm step={step} />,
    judges: (
      <>
        <Text kind="heading">The judges aren't done</Text>
        <Button
          title="Ask the judges"
          disabled={step.busy}
          onPress={() => step.send('judges')}
        />
      </>
    ),
    people: (
      <>
        <Text kind="heading">Find more reviewers</Text>
        <Text kind="muted">
          Some places are empty. You can fill them in the dashboard.
        </Text>
      </>
    ),
  };
  return (
    <View
      style={[
        styles.panel,
        {
          gap: 14,
          marginBottom: 28,
          borderColor: colors.brass,
          backgroundColor: colors.table,
        },
      ]}
    >
      {forms[todo.step]}
      {step.error ? (
        <Text style={[styles.error, { marginBottom: 0 }]}>{step.error}</Text>
      ) : null}
    </View>
  );
}

const nameOf = (item) =>
  item.model
    ? `${item.model} (AI reviewer)`
    : item.person?.name || 'Empty place';

function Place({ place }) {
  const { colors, styles } = useTheme();
  const result = HOLDS_UP[place.holds_up];
  const waiting = place.skipped ? "Didn't check it" : 'Not done yet';
  return (
    <View style={styles.vote}>
      <View style={styles.between}>
        <Text kind="bold" style={{ flex: 1 }}>
          {nameOf(place)}
        </Text>
        <Text
          kind={result ? 'bold' : 'small'}
          style={result && { color: colors[result.color] }}
        >
          {result?.label || (place.done ? 'Done' : waiting)}
        </Text>
      </View>
      {place.note ? <Text kind="small">{place.note}</Text> : null}
      {place.text ? <Text kind="muted">{place.text}</Text> : null}
    </View>
  );
}

const Title = (props) => (
  <Text kind="heading" style={{ marginTop: 28, marginBottom: 8 }} {...props} />
);

export default function Review({ route, navigation }) {
  const { colors, styles } = useTheme();
  const { id } = route.params;
  const {
    data: review,
    error,
    reload,
  } = useLoad(
    () => api.review(id),
    (latest) => (latest?.stage in ENDINGS ? 0 : latest?.running ? 2500 : 8000),
  );
  // after you give a place back you may not see this review any more
  const step = useStep(id, (name) =>
    name === 'decline' ? navigation.goBack() : reload(),
  );

  if (!review)
    return (
      <Screen error={error} onRefresh={reload}>
        {!error && <Loading />}
      </Screen>
    );
  const votes = review.votes.map((vote) => ({ ...vote, agent: vote.judge }));
  const session = { judges: JUDGES, votes };
  const at = stepNumber(review.stage);
  // a reviewer needs the work first
  const checking = review.todo.some((todo) => todo.step === 'check');
  const work = (
    <View style={{ marginBottom: 28 }}>
      <Text kind="heading" style={{ marginBottom: 8 }}>
        The work
      </Text>
      <Text selectable style={styles.panel}>
        {review.body}
      </Text>
    </View>
  );
  return (
    <Screen error={error || review.judges_error} onRefresh={reload}>
      <Text kind="title">{review.title}</Text>
      <Text kind="muted" style={{ marginTop: 6 }}>
        {review.question}
      </Text>
      <View style={{ marginVertical: 22 }}>
        {REVIEW_STEPS.map(([name, label], i) => (
          <View key={name} style={[styles.status, { minHeight: 30 }]}>
            <Dot color={i < at ? 'yes' : i === at ? 'brass' : 'empty'} />
            <Text
              kind={i === at ? 'bold' : undefined}
              style={i > at && { color: colors.muted }}
            >
              {i === at ? `${label}: ${whereText(review)}` : label}
            </Text>
          </View>
        ))}
        {review.stage in ENDINGS && (
          <Text kind="heading" style={{ marginTop: 12 }}>
            {ENDINGS[review.stage]}
          </Text>
        )}
        {review.reason ? <Text>{review.reason}</Text> : null}
      </View>

      {checking && work}
      {review.todo.map((todo) => (
        <YourStep
          key={`${todo.step} ${todo.college}`}
          todo={todo}
          step={step}
        />
      ))}

      {!checking && work}

      {review.objections.length > 0 && <Title>Objections</Title>}
      {review.objections.map((item) => (
        <View
          key={item.id}
          style={[
            styles.panel,
            {
              marginBottom: 10,
              borderLeftWidth: 3,
              borderLeftColor: colors.feather,
              gap: 6,
            },
          ]}
        >
          <Text kind="bold">
            {nameOf(item)} for {item.college}
          </Text>
          <Text>{item.text}</Text>
          <Text kind="muted">{objectionText(item)}</Text>
          {item.answers.map((answer) => (
            <Text key={answer.judge} kind="small">
              {niceName(answer.judge)} says it's{' '}
              {answer.holds ? 'right' : 'wrong'}: {answer.text}
            </Text>
          ))}
        </View>
      ))}

      {(votes.length > 0 || review.stage === 'judges') && (
        <>
          <Title>The judges</Title>
          <SeatArc session={session} size={270} />
          <Text
            kind="small"
            style={{ textAlign: 'center', marginVertical: 14 }}
          >
            These are AI. They can all be wrong together.
          </Text>
          <VoteList session={session} />
        </>
      )}

      {review.agree ? (
        <>
          <Title>President</Title>
          <Text kind="bold">They agree</Text>
          <Text>{review.agree}</Text>
          <Text kind="bold" style={{ marginTop: 10 }}>
            They disagree
          </Text>
          <Text>{review.disagree}</Text>
        </>
      ) : null}

      {review.colleges.map((college) => (
        <View key={college.name}>
          <Title>{college.name}</Title>
          {college.parts.map((part, i) => (
            <View key={i} style={styles.vote}>
              <Text kind="bold">{niceName(part.agent)} (AI agent)</Text>
              <Text kind="muted">{part.text}</Text>
            </View>
          ))}
          {college.places.map((place) => (
            <Place key={place.id} place={place} />
          ))}
        </View>
      ))}
    </Screen>
  );
}
