import { GoogleGenAI } from '@google/genai';

/** One turn as the model sees it: Gemini calls the assistant's side `model`. */
export interface ModelTurn {
  role: 'user' | 'model';
  text: string;
}

export interface JsonGeneration {
  system: string;
  turns: ModelTurn[];
  /** JSON Schema the answer must follow. */
  schema: object;
}

/**
 * What Tryb AI needs from a language model: a JSON answer to a conversation.
 * Kept this narrow so tests can stand in a fake and the provider can change
 * without touching the assistant.
 */
export interface AiModel {
  generateJson(request: JsonGeneration): Promise<string>;
}

/** Gemini answered with nothing usable — blocked, empty or cut off. */
export class EmptyAnswerError extends Error {
  constructor(reason: string | undefined) {
    super(`Gemini returned no text${reason ? ` (${reason})` : ''}`);
    this.name = 'EmptyAnswerError';
  }
}

export function createGeminiModel(options: {
  apiKey: string;
  model: string;
  timeoutMs: number;
}): AiModel {
  const client = new GoogleGenAI({ apiKey: options.apiKey });

  return {
    async generateJson({ system, turns, schema }) {
      const response = await client.models.generateContent({
        model: options.model,
        contents: turns.map((turn) => ({ role: turn.role, parts: [{ text: turn.text }] })),
        config: {
          systemInstruction: system,
          responseMimeType: 'application/json',
          responseJsonSchema: schema,
          temperature: 0.6,
          abortSignal: AbortSignal.timeout(options.timeoutMs),
        },
      });

      const text = response.text;
      if (!text) throw new EmptyAnswerError(response.candidates?.[0]?.finishReason);
      return text;
    },
  };
}
