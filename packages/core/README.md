# @synapsenodes/core

The AI Runtime Layer for Frontend Applications. SynapseJS bridges your LLM (Groq, Gemini, OpenAI) and your web UI, providing a structured toolkit for AI agents to interact with the DOM.

## Installation

Use `npm install @synapsenodes/core` when a registry release is available. For an unpublished revision, clone [SynapseJS](https://github.com/ziuus/SynapseJS) and run the following commands from its repository root:

```bash
npm ci --workspace @synapsenodes/core --include-workspace-root=false --ignore-scripts
npm run build --workspace @synapsenodes/core
npm pack --workspace @synapsenodes/core --ignore-scripts
```

Install the resulting `synapsenodes-core-0.3.0.tgz` archive from its absolute path in your React project. Build before packing so all declaration files and both CJS/ESM exports are included. The root and `/client` subpath expose named ESM imports and CommonJS exports with matching declaration formats. Use named ESM imports or CommonJS `require`/named imports, not default imports.

After the locked workspace install, run `npm run test:package-exports --workspace @synapsenodes/core` to build, pack and verify strict NodeNext ESM/CJS consumers with an independent offline install. This uses the existing npm dependency cache; it does not call an AI provider or publish anything.

## Features

- **20+ Built-in Tools**: Click, fill, scroll, navigate, and more.
- **Provider Agnostic**: Seamless support for Groq, Google Gemini, and OpenAI.
- **Signal-Based Architecture**: Your frontend stays in control via typed signals.
- **TypeScript First**: Full type safety for all tool arguments and signals.

## Quick Start

```typescript
import { Agent } from "@synapsenodes/core";

const agent = new Agent({
  llmProvider: "groq",
  apiKey: process.env.GROQ_API_KEY,
});

const result = await agent.run(messages, domElements);
```

For full documentation, visit [synapsejs.com](https://synapsejs.com).
