# Model test behind the Claude edit

The Claude edit says: "We gave Haiku, Sonnet and Opus the same three tasks. All three got every one right."
This is how that was checked.

## Method

- Every model got the identical message in `prompt.txt`, with no tools allowed and one reply.
- Task 1 (extraction): six dates to convert. Expected, in order: 2026-03-03, 2026-03-10, 2026-04-15, 2026-05-21, 2026-06-12, 2026-09-30.
- Task 2 (coding): a `parse_duration` function, graded by the 30 hidden cases in `grade2.py` (14 valid inputs, 16 that must raise `ValueError`).
- Task 3 (reasoning): numbers from 1 to 9,999 whose digits add up to 21 and that are divisible by 3. Expected answer: 592 (the divisibility rule makes the second condition redundant).
- One run per model, December 2026.

## Results

| Model  | Task 1 | Task 2 (hidden tests) | Task 3 | Score | Wall time |
|--------|--------|-----------------------|--------|-------|-----------|
| Haiku  | 6/6 dates | 30/30 | 592 | 3/3 | 21.6 s |
| Sonnet | 6/6 dates | 30/30 | 592 | 3/3 | 15.0 s |
| Opus   | 6/6 dates | 30/30 | 592 | 3/3 | 43.5 s |
| Fable  | not run | not run | not run | not tested | none |

Fable was not run: the request was refused because the account had no usage credits for it.

Wall time includes agent start up and is from a single run, so it is noisy (Haiku came in slower than Sonnet here).
It is reported for completeness and is not used in the video.

The ChatGPT models were not tested: there is no OpenAI access from this environment.
The ChatGPT edit describes them only as OpenAI does, and shows relative prices.
