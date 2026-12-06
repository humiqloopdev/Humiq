// Every LLM backend (currently Gemini) implements
// this contract. Which one is active is read from the LlmSetting DB row, not
// hardcoded, so admins can swap provider/model/endpoint from /admin/llm-settings
// without a redeploy.
export interface AiProviderConfig {
  provider: string;
  model: string;
  endpoint: string;
  apiKey?: string;
  promptTemplate?: string | null;
}

export interface AiProvider {
  complete(prompt: string, config: AiProviderConfig): Promise<string>;
}
