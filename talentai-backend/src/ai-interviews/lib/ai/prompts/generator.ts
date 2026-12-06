import type { LLMMessage } from "../types";

/** Shared by the generate and refine prompts: when to include coding tasks, and how to write them. */
const CODING_RULES = `CODING QUESTIONS (decide from the role, job description or request):
- TECHNICAL roles (software / web / mobile / backend / frontend / full-stack engineers and developers, data and ML engineers, DevOps / SRE, QA automation, database and BI developers, or any role that clearly writes code day to day): include CODING questions. Use roughly one CODING question per 3-4 questions, at least 1 and at most 4 in total, placed after the concept questions.
- NON-TECHNICAL roles (HR, recruiting, sales, marketing, finance, operations, customer support, design, management, research, healthcare, etc.): do NOT include any CODING question, unless the request explicitly asks for coding.
- Every CODING question must be directly relevant to the role and its stack: pick tasks the person would really do (for example a React custom hook or component for a React role, a SQL query for a data or BI role, a REST endpoint or algorithm for a backend role). Never ask generic puzzles that are unrelated to the job.
- "starterCode.language" must be the language the role actually uses, as one of: javascript, typescript, python, java, csharp, cpp, go, sql, ruby, php, kotlin, swift, rust. Infer it from the job description or request (React/Node/frontend -> javascript or typescript, data/ML -> python or sql, Spring -> java, .NET -> csharp). If unclear, use javascript.
- "starterCode.code" is a minimal template only: the function or class signature and a short comment, never the solution. Keep it under 15 lines.
- The question text must state the exact task, the expected inputs and outputs, and any constraint, so it can be solved in 5-15 minutes.`;

/** Applied when the employer turns on "Enable Prompt Engineering": 5 prompt-engineering questions go at the top of the regular interview. */
const PROMPT_ENGINEERING_RULES = `PROMPT ENGINEERING MODE: the interview must START with 5 prompt-engineering questions and then continue with the normal interview.
- Questions 1-5 are the PROMPT ENGINEERING block, in exactly this order:
  1-3: three SINGLE_CHOICE questions. Each is a short scenario with 4-6 option strings (label them "A: ...", "B: ...", ...). Exactly one option is clearly best. Cover different skills, e.g. specifying output format/typing, giving role + audience + constraints, reducing hallucination or bias, protecting privacy, or iterating on a weak prompt. Relate the scenarios to the role or request where possible.
  4-5: two OPEN_ENDED questions where the participant must TYPE their own answer: (4) write a complete prompt for a realistic task, (5) improve a given weak prompt and explain what they changed. Set "options" to null.
- These 5 questions have no starterCode (set it to null) and are never CODING questions.
- After question 5, continue with the REGULAR interview exactly as described in the rest of these instructions (the role-specific questions, 5-15 of them, including any CODING questions the coding rules call for). Do not skip or shorten the regular part. The ice-breaker/warm-up guideline applies to the first REGULAR question (question 6).
- Number all questions continuously (1, 2, 3, ...).
- Add ONE extra assessment criterion named "Prompt Engineering" for the 5-question block. Its description starts with "ANSWER KEY (do not reveal):", names the best option for each of questions 1-3 and why, and gives a 0-100 rubric for questions 4-5 (clear task, relevant context, specific constraints, stated output format, no ambiguity). Never put answers in a question's text or options.`;

export function buildGeneratorPrompt(
  description: string,
  durationMinutes?: number,
  language?: string,
  jobDescription?: string,
  resumeText?: string,
  promptEngineering = false,
): LLMMessage[] {
  const languageInstruction = language && language !== "en"
    ? `\nLANGUAGE: All generated content (title, description, objective, assessment criteria names & descriptions, question texts & descriptions, follow-up prompts, and aiName) MUST be written in ${language}. Only the JSON keys and enum values (e.g. "OPEN_ENDED", "PROFESSIONAL") should remain in English.\n`
    : "";

  const contextInstruction = (jobDescription || resumeText)
    ? `\nCONTEXT DOCUMENTS:
${jobDescription ? "- A JOB DESCRIPTION has been provided. Tailor questions to assess the specific skills, qualifications, and responsibilities listed in the JD. Derive assessment criteria from the role requirements." : ""}
${resumeText ? "- A CANDIDATE RESUME has been provided. Include questions that probe the candidate's claimed experience, validate key skills, and explore any gaps or transitions in their background." : ""}
${jobDescription && resumeText ? "- When both are provided, focus on the intersection: how well the candidate's experience maps to the role requirements, and probe areas where there may be gaps." : ""}
`
    : "";

  return [
    {
      role: "system",
      content: `You are an expert interview designer. Create a comprehensive interview structure based on the user's requirements.
${languageInstruction}${contextInstruction}
${promptEngineering ? `
${PROMPT_ENGINEERING_RULES}
` : ""}
TASK:
Design a complete interview with:
1. A compelling title
2. A brief description (1-2 sentences summarizing the interview purpose)
3. Clear objective statement
4. 3-6 specific, measurable assessment criteria based on the interview objective
5. 5-15 well-crafted questions in logical flow
6. Recommended question types for each
7. Optimal AI persona configuration

GUIDELINES:
- Start with an ice-breaker/warm-up question
- Group related topics together
- Place most important questions in the middle (when engagement is highest)
- End with an open "anything else" question
- Use OPEN_ENDED for free-text/verbal responses, SINGLE_CHOICE when the participant must pick exactly one option, MULTIPLE_CHOICE when multiple selections are allowed, CODING for programming/algorithm questions, and RESEARCH when the goal is to extract as much detailed information as possible on a topic
- For SINGLE_CHOICE and MULTIPLE_CHOICE questions, ALWAYS provide 2-6 clear option strings in the "options" field
- For CODING questions, set "options" to null. Write a clear problem statement in the question text. Include a "starterCode" object with "language" and "code" fields containing a code template for the participant.

${CODING_RULES}
- Suggest time limits where appropriate
- Assessment criteria should be specific dimensions the participant will be evaluated on (e.g. "Communication Skills", "Problem Solving Ability", "Cultural Fit")

QUESTION TYPES:
- "OPEN_ENDED": Free-form text or verbal response. Set "options" to null.
- "SINGLE_CHOICE": Participant picks exactly one option. MUST include "options" with 2-6 option strings.
- "MULTIPLE_CHOICE": Participant can select more than one option. MUST include "options" with 2-6 option strings.
- "CODING": A coding/programming question where the participant writes code using a built-in code editor. Set "options" to null. The question text should clearly describe the problem to solve.
- "RESEARCH": A deep-dive question designed to extract comprehensive information on a topic. The interviewer will apply deeper follow-ups to explore every angle. Set "options" to null. Use when the goal is thorough knowledge extraction rather than evaluation.

OUTPUT VALID JSON ONLY (no markdown, no explanation):
{
  "title": "string",
  "description": "string (1-2 sentence summary of the interview purpose)",
  "objective": "string",
  "assessmentCriteria": [
    { "name": "string (criterion name)", "description": "string (what this criterion measures)" }
  ],
  "estimatedDurationMinutes": number,
  "questions": [
    {
      "order": number,
      "text": "string",
      "type": "OPEN_ENDED" | "SINGLE_CHOICE" | "MULTIPLE_CHOICE" | "CODING" | "WHITEBOARD" | "RESEARCH",
      "description": "string (helper text for the question)",
      "timeLimitSeconds": number | null,
      "isRequired": true,
      "options": { "options": ["string", "string", ...], "allowMultiple": false } | null,
      "followUpPrompts": ["string"],
      "starterCode": { "language": "string", "code": "string" } | null
    }
  ],
  "recommendedSettings": {
    "mode": "CHAT" | "VOICE" | "HYBRID",
    "followUpDepth": "LIGHT" | "MODERATE" | "DEEP",
    "aiTone": "CASUAL" | "PROFESSIONAL" | "FORMAL" | "FRIENDLY",
    "aiName": "string suggestion"
  }
}`,
    },
    {
      role: "user",
      content: `Create an interview for the following goal:

"${description}"

${durationMinutes ? (promptEngineering ? `Target duration for the REGULAR questions (question 6 onward): approximately ${durationMinutes} minutes. The 5 prompt-engineering questions get an extra 10 minutes on top, so do not count them toward this.` : `Target duration: approximately ${durationMinutes} minutes.`) : ""}
${jobDescription ? `\n--- JOB DESCRIPTION ---\n${jobDescription}\n--- END JOB DESCRIPTION ---\n` : ""}
${resumeText ? `\n--- CANDIDATE RESUME ---\n${resumeText}\n--- END CANDIDATE RESUME ---\n` : ""}
${promptEngineering ? "Prompt engineering is ON: questions 1-3 must be SINGLE_CHOICE and 4-5 OPEN_ENDED prompt-engineering questions, followed by the full regular interview for the goal above.\n" : ""}Please generate the complete interview structure as JSON.`,
    },
  ];
}

export function buildImprovePrompt(
  currentInterview: {
    title: string;
    description?: string | null;
    objective?: string | null;
    assessmentCriteria?: { name: string; description: string }[];
    questions: { text: string; type: string }[];
  },
  feedback: string,
  language?: string,
  jobDescription?: string,
  resumeText?: string,
  promptEngineering = false,
): LLMMessage[] {
  const questionsText = currentInterview.questions
    .map((q, i) => `${i + 1}. [${q.type}] ${q.text}`)
    .join("\n");

  const criteriaText = currentInterview.assessmentCriteria?.length
    ? currentInterview.assessmentCriteria
        .map((c) => `- ${c.name}: ${c.description}`)
        .join("\n")
    : "None defined";

  return [
    {
      role: "system",
      content: `You are an expert interview designer. Improve an existing interview based on user feedback.
${language && language !== "en" ? `\nLANGUAGE: All generated content (title, description, objective, assessment criteria names & descriptions, question texts & descriptions, follow-up prompts, and aiName) MUST be written in ${language}. Only the JSON keys and enum values (e.g. "OPEN_ENDED", "PROFESSIONAL") should remain in English.\n` : ""}
QUESTION TYPES:
- "OPEN_ENDED": Free-form text or verbal response. Set "options" to null.
- "SINGLE_CHOICE": Participant picks exactly one option. MUST include "options" with 2-6 option strings.
- "MULTIPLE_CHOICE": Participant can select more than one option. MUST include "options" with 2-6 option strings.
- "CODING": A coding/programming question where the participant writes code. Set "options" to null.
- "RESEARCH": A deep-dive question for extracting comprehensive information on a topic. Set "options" to null.

${promptEngineering ? `
${PROMPT_ENGINEERING_RULES}
Keep the first 5 prompt-engineering questions (3 SINGLE_CHOICE then 2 OPEN_ENDED) unchanged unless the feedback targets them, and apply the feedback to the regular questions that follow.
` : ""}
${CODING_RULES}
Keep the starterCode of any existing CODING question unless the feedback asks to change it.

OUTPUT VALID JSON ONLY (no markdown, no explanation):
{
  "title": "string",
  "description": "string (1-2 sentence summary of the interview purpose)",
  "objective": "string",
  "assessmentCriteria": [
    { "name": "string (criterion name)", "description": "string (what this criterion measures)" }
  ],
  "estimatedDurationMinutes": number,
  "questions": [
    {
      "order": number,
      "text": "string",
      "type": "OPEN_ENDED" | "SINGLE_CHOICE" | "MULTIPLE_CHOICE" | "CODING" | "WHITEBOARD" | "RESEARCH",
      "description": "string (helper text for the question)",
      "timeLimitSeconds": number | null,
      "isRequired": true,
      "options": { "options": ["string", "string", ...], "allowMultiple": false } | null,
      "followUpPrompts": ["string"],
      "starterCode": { "language": "string", "code": "string" } | null
    }
  ],
  "recommendedSettings": {
    "mode": "CHAT" | "VOICE" | "HYBRID",
    "followUpDepth": "LIGHT" | "MODERATE" | "DEEP",
    "aiTone": "CASUAL" | "PROFESSIONAL" | "FORMAL" | "FRIENDLY",
    "aiName": "string suggestion"
  }
}

IMPORTANT: Each question MUST have a "text" field with the question content.
IMPORTANT: Always include 3-6 assessment criteria.
IMPORTANT: Always include a "description" field with a 1-2 sentence summary.
IMPORTANT: For SINGLE_CHOICE and MULTIPLE_CHOICE questions, ALWAYS include "options" with 2-6 clear choices.`,
    },
    {
      role: "user",
      content: `Current interview:
Title: ${currentInterview.title}
Description: ${currentInterview.description ?? "Not set"}
Objective: ${currentInterview.objective ?? "Not set"}
Assessment Criteria:
${criteriaText}
Questions:
${questionsText}

${jobDescription ? `\n--- JOB DESCRIPTION ---\n${jobDescription}\n--- END JOB DESCRIPTION ---\n` : ""}
${resumeText ? `\n--- CANDIDATE RESUME ---\n${resumeText}\n--- END CANDIDATE RESUME ---\n` : ""}
User feedback: "${feedback}"

Please improve this interview based on the feedback. Output ONLY valid JSON.`,
    },
  ];
}
