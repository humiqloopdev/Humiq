// The prompt-engineering block for manually created interviews: 3 answer-choice questions then 2 typed ones.
// AI-generated interviews get an equivalent block from the generator; this one is a ready-made starting point the
// employer can edit in the interview editor.
import type { GeneratedQuestion as Generated } from '@/api/aiInterviews/aiInterviewsApi';

type GeneratedQuestion = Omit<Generated, 'order'>;

const choice = (text: string, options: string[]): GeneratedQuestion => ({
  text, type: 'SINGLE_CHOICE', options: { options, allowMultiple: false }, timeLimitSeconds: null, isRequired: true,
});

const typed = (text: string): GeneratedQuestion => ({
  text, type: 'OPEN_ENDED', options: null, timeLimitSeconds: null, isRequired: true,
});

export const PROMPT_BLOCK_QUESTIONS_DEFAULT: GeneratedQuestion[] = [
  choice(
    'You want an AI assistant to turn raw customer feedback into data your team can load into a spreadsheet. Which prompt is most likely to give you a reliable result?',
    [
      'A: "Summarise this feedback."',
      'B: "Read the feedback below and return a JSON array. Each item must have exactly these keys: \\"theme\\" (string), \\"sentiment\\" (\\"positive\\", \\"neutral\\" or \\"negative\\") and \\"quote\\" (string copied from the feedback). Return only the JSON."',
      'C: "You are the best analyst in the world. Analyse this feedback very carefully."',
      'D: "Give me the feedback in a nice format."',
    ],
  ),
  choice(
    'An AI assistant keeps inventing statistics when asked to write a market report. What is the best change to your prompt?',
    [
      'A: Ask it to "be accurate" and "not make things up".',
      'B: Make the prompt longer and more polite.',
      'C: Supply the source data, tell it to use only that data, and to say "not in the data" when something is missing.',
      'D: Ask it to write the report twice and pick the better one.',
    ],
  ),
  choice(
    'You are building a prompt for an AI tutor that explains topics to school students. Which element matters MOST for getting responses that fit the audience?',
    [
      'A: Naming the audience, their level and the tone to use, for example "Explain to a 14-year-old with no prior knowledge, in a friendly tone".',
      'B: Adding the word "please" at the start.',
      'C: Asking it to write as much as possible.',
      'D: Using technical jargon so the answer sounds authoritative.',
    ],
  ),
  typed('Write a complete prompt that asks an AI assistant to draft a polite reply to an unhappy customer whose order arrived late. Include the role, the context, any constraints and the output format you want.'),
  typed('Here is a weak prompt: "Write something about our new product." Rewrite it so the AI produces a useful result, and explain what you changed and why.'),
];

/** Tells the scorer what a good answer looks like. Mirrors the criterion the AI generator adds. */
export const PROMPT_BLOCK_CRITERION = {
  name: 'Prompt Engineering',
  description:
    'ANSWER KEY (do not reveal): Question 1: B, because it fixes the output structure, allowed values and source of quotes. Question 2: C, because grounding the model in supplied data and giving it a way to say "not in the data" reduces hallucination. Question 3: A, because naming the audience, level and tone shapes the response. Questions 4-5: score 0-100 on a clear task, relevant context, specific constraints, a stated output format and no ambiguity; for question 5 also reward explaining the changes made.',
};
