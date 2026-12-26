import { z } from "zod";

export const signupSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address")),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address")),
  password: z.string().min(1, "Password is required").max(128),
});

export const createChatSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
});

export const renameChatSchema = z.object({
  title: z.string().trim().min(1, "Title cannot be empty").max(120),
});

export const sendMessageSchema = z.object({
  content: z.string().trim().min(1, "Message cannot be empty").max(8000),
  temperature: z.number().min(0).max(1.5).optional(),
});

export const regenerateSchema = z.object({
  temperature: z.number().min(0).max(1.5).optional(),
});

export const generateQuestionsSchema = z.object({
  topic: z.string().trim().min(2, "Enter a topic").max(200),
  role: z.string().trim().min(2).max(120).default("Full-Stack Software Engineer"),
  count: z.number().int().min(1).max(5).default(3),
  difficulty: z.enum(["junior", "mid", "senior"]).default("mid"),
  temperature: z.number().min(0).max(1.5).optional(),
});

export const scoreAnswerSchema = z.object({
  topic: z.string().trim().min(2).max(200).default("General"),
  question: z.string().trim().min(5, "Enter the interview question").max(2000),
  answer: z.string().trim().min(2, "Enter your answer").max(8000),
  temperature: z.number().min(0).max(1.5).optional(),
});

export const toolChatSchema = z.object({
  message: z.string().trim().min(2, "Enter a message").max(8000),
  temperature: z.number().min(0).max(1.5).optional(),
  maxSteps: z.number().int().min(1).max(5).optional(),
});

export const invokeToolSchema = z.object({
  name: z.string().trim().min(1, "Tool name is required").max(100),
  args: z.record(z.string(), z.unknown()).default({}),
});

export const startAgentPlanSchema = z.object({
  weakTopics: z.array(z.string().trim().min(1).max(120)).min(1, "Add at least one topic").max(10),
  hoursPerWeek: z.number().min(0.5).max(40).default(6),
  weeks: z.number().int().min(1).max(12).default(2),
});

export const resumeAgentPlanSchema = z.object({
  threadId: z.string().trim().min(1, "threadId is required").max(120),
  messageId: z.string().trim().min(1).max(120).optional(),
  decision: z.enum(["approve", "reject"]),
  feedback: z.string().trim().max(500).optional(),
});
