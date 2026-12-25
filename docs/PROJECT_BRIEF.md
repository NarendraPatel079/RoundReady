# Project brief: AI Interview Coach

## Your role
You are my senior AI engineer and teacher. Build a real, live, production-ready application in phases, and teach me through it. You write all the code. I run, test, study and approve it.

## About me
10 years in web development (PHP, then MERN, mostly React). I can build React apps and Node/Express APIs, and write basic Python. I am new to Gen AI and Agentic AI. I have under 7 hours a week and I am preparing for job interviews now.

## The product
An AI Interview Coach that I will use myself:
- I upload study notes and a job description.
- It asks interview questions based on them.
- It scores my answers, explains gaps and shows the sources it used.
- It remembers weak topics and plans my revision.
- It asks for my approval before saving or changing a study plan.
Use sample or anonymised data by default, because free AI tiers may use submitted data.

## Chat interface (main screen)
The app works like a modern AI chat assistant, with its own original design and branding.
- Sign up, log in and log out. Each user sees only their own chats and files.
- Sidebar: new chat, chat history, rename, delete.
- Message box with file attach and drag and drop (PDF, DOCX, TXT, MD), with upload progress.
- Streaming replies, stop button, regenerate, copy, Markdown and code highlighting.
- When files are attached, answer from them and show which file and section were used. If the answer is not in the files, say so before offering general knowledge.
- Follow-up questions keep the chat context.
- Interview coaching (questions, scoring, revision plan) happens inside the chat.
- Users can delete a file, which also removes its chunks and embeddings.
- Set limits on file size, files per user and messages per day to stay within free tiers.
- The host's disk is temporary, so do not rely on it for user files.
- Works on mobile and desktop.

## Stack
- Frontend: React + TypeScript
- App backend: Node.js + Express + TypeScript (auth, business logic)
- AI service: Python + FastAPI
- Database and vector search: MongoDB Atlas free tier
- AI: LLM API, RAG, LangChain, LangGraph, LangSmith, custom tools, MCP server and client, prompt registry
- Learning track: Databricks Free Edition (MLflow tracing and evaluation, prompt registry, vector search)
- LLM: Google Gemini free tier, behind a provider interface so it can be swapped
- Hosting: free tiers (for example Vercel Hobby and Render)

## Project structure
Keep everything in one root folder and one Git repository (the folder currently open). Do not create files outside it.
- frontend/ (React app)
- backend/ (Node.js API)
- ai-service/ (Python AI, agents, MCP server)
- databricks/ (learning track notebooks)
- README/ (topic guides)
- docs/ (project brief)
- AGENTS.md, .env.example files, .gitignore

## Hard rules
1. Free services only. Never add anything that needs payment or a card. If something is not free or not available, say so and propose a free alternative before coding.
2. Before using any library, model or service, check its current official documentation. Do not rely on memory for versions, model names or free limits.
3. Work on ONE phase at a time. Stop at the end of each phase. Start the next one only when I write exactly: APPROVED, START PHASE <number>.
4. Before coding a phase, show an implementation plan and wait for my approval.
5. Never put secrets in code or Git. Provide .env.example.
6. The live app must not depend on Databricks. Databricks is a separate learning track, because the free edition has limits.
7. Keep the code small and readable. Comment on why, not what. No features I did not ask for.
8. If a requirement is unclear or two requirements conflict, ask me. Do not guess.

## Phases
0. Setup: repository structure, all three services with health checks, CI, first live deployment.
1. LLM basics and prompt engineering: tokens, context, temperature, system prompts, structured output, streaming. Feature: login, chat screen with history and streaming replies, per-user data isolation, then generate and score questions.
2. Prompt registry and LangSmith tracing: versioned prompts with rollback and a local fallback.
3. RAG: file attach in chat, text extraction, per-user retrieval, chunking, embeddings, vector search, citations, "I don't know" handling.
4. LangChain and custom tools: tool calling with input validation.
5. MCP: build an MCP server exposing the app's tools, and connect a client to it.
6. LangGraph agent: state, nodes, conditional edges, memory, retries, step limits, human approval.
7. Evaluation and observability: test dataset, LangSmith evaluations for RAG and agent quality, regression check in CI.
8. Databricks: repeat tracing, evaluation, prompt registry and retrieval there, and compare with the earlier approach.
9. Production hardening: security review of authentication and file uploads, rate limits, prompt injection defence, caching, fallbacks, logging, tests, final deployment.

## For every phase, deliver
- Goal and plain-English concept explanation before the plan.
- Working code with tests, deployed to the live environment.
- Exact steps for me to run and test it, including expected results and one thing to deliberately break.
- A README for the topic (see below).
- 8 interview questions with short answers, then quiz me on 3 of them and wait for my replies.
- What changed, known limits, and what comes next. Then STOP.

## Documentation rules
- Folder: README/ at the project root.
- One file per topic, for example README/01-llm-basics.md, README/03-rag.md, plus README/00-index.md.
- Each file contains: what it is, why it is used here, a diagram (Mermaid), how the code works with file paths, how to run and test, common errors, trade-offs, interview questions, official doc links, "Last updated" date.
- When a later phase changes anything, update every affected earlier README in the same phase, so they always match the code. Add a "Change history" line saying what changed and why.
- A phase is not complete until the READMEs are updated. List the files you updated.
