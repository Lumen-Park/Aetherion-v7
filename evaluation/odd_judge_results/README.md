# Does one different judge help?

Not here. I gave one judge a model from another family, to see if it catches
mistakes the other six miss. It didn't catch any.

## What I did

- 100 science questions from the ARC Challenge test set. `llama3.2:3b` answered
  them in random order until I had 50 right and 50 wrong answers.
- Run 1 (`votes_same.jsonl`): all seven judges use `llama3.2:3b`.
- Run 2 (`votes_odd.jsonl`): same answers, but the Evaluator uses `qwen2.5:3b`.
- "Objects" means the judge voted reject or revision.
- "The six are wrong" means at least 4 of the other 6 approved a wrong answer.
  I picked that before looking at any votes.

## What came out

| The Evaluator objects when... | Llama | Qwen |
|---|---|---|
| the six are wrong (main question) | 0 of 29 | 0 of 29 |
| all six approve a wrong answer | 0 of 5 | 0 of 5 |
| most of the six object to a right answer | 4 of 7 | 0 of 7 |
| any wrong answer | 7 of 50 | 1 of 50 |
| any right answer | 5 of 50 | 0 of 50 |

With 0 of 29, the real rate could still be anywhere up to about 12%.

Qwen approved 99 of 100 answers, and half of them were wrong. So it mostly
just says yes.

The whole panel isn't good at this either. In run 1, at least 4 of 7 judges
approved 40 of the 50 wrong answers and 42 of the 50 right ones. Only the
Critic clearly objected more to wrong answers (40 of 50, and 24 of 50 right ones).

## Don't read too much into it

- These are tiny models. Bigger ones could do better.
- I only tried one other model, in one seat.
- Judges only sent a vote, without writing a reason first like in the app. That
  could make them worse.
- The judges that didn't change still voted differently 24 out of 600 times,
  even at temperature 0. So small differences mean nothing.
- I threw away a first try after about 10 votes, because Llama ran out of space
  before voting. I also restarted Ollama with another cache setting about 50
  votes into run 1.

## Run it yourself

`python -m evaluation.odd_judge compare` gives the numbers again.

To collect new votes, move the three `.jsonl` files away and start with `pick`.
You need the questions for that: download [ARC](https://allenai.org/data/arc)
from the Allen Institute for AI. It's for non-commercial research and they don't
allow sharing copies, so `questions.jsonl` here only has the question ids, the
letter Llama picked and if it was right. Don't commit the one `pick` makes.
