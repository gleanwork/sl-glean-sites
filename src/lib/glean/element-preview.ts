import type { DataType, DataTypeConfig, ElementResultData } from '@/lib/types/data-types';
import { getAgentIdForDataType } from './agent-ids';
import { callGleanAgent, callGleanChat, searchPeople } from './api-client';
import { parseElementResponse } from './parsers';
import { assemblePrompt, buildConfigHints } from './prompts';
import { substituteVariables } from '@/lib/utils/variables';

export interface PreviewResult {
  data: ElementResultData | null;
  error?: string;
  rawPrompt: string;
  rawResponse: string;
}

function buildAgentQuery(
  instruction: string,
  dataTypeConfig: DataTypeConfig,
  customExplanation: string | undefined,
  vars: Record<string, string>,
): string {
  const query = substituteVariables(instruction, vars);
  const parts: string[] = [query];
  const hints = buildConfigHints(dataTypeConfig);
  if (hints) parts.push(hints);
  if (customExplanation) parts.push(substituteVariables(customExplanation, vars));
  return parts.join('\n\n');
}

/**
 * Execute an element spec and return the parsed result.
 * Mirrors SiteViewer's executeElement logic but is stateless --
 * no caching, no React state, just input → output.
 */
export async function executeElementPreview(params: {
  instruction: string;
  dataType: DataType;
  dataTypeConfig: DataTypeConfig;
  customExplanation?: string;
  customPromptOverride?: string;
  token: string;
  variableValues?: Record<string, string>;
}): Promise<PreviewResult> {
  const {
    instruction, dataType, dataTypeConfig,
    customExplanation, customPromptOverride,
    token, variableValues = {},
  } = params;

  // Branch A: people_grid uses dedicated two-phase MCP lookup (search → profile resolution)
  if (dataType === 'people_grid') {
    const query = substituteVariables(instruction, variableValues);
    const gridData = await searchPeople(query, token);
    return {
      data: gridData,
      error: gridData.people.length === 0 ? 'No people found for this query.' : undefined,
      rawPrompt: `[MCP Search] query="${query}"`,
      rawResponse: JSON.stringify(gridData, null, 2),
    };
  }

  // Branch B: per-data-type agent (primary path for all other types)
  const agentId = getAgentIdForDataType(dataType);
  if (agentId && !customPromptOverride) {
    const agentQuery = buildAgentQuery(instruction, dataTypeConfig, customExplanation, variableValues);
    const result = await callGleanAgent(agentId, token, { query: agentQuery });
    const parsed = parseElementResponse(result.text, dataType);
    return {
      data: parsed.data,
      error: parsed.error,
      rawPrompt: agentQuery,
      rawResponse: result.text,
    };
  }

  // Branch C: chat fallback (no agent configured, or custom prompt override)
  const userInstruction = substituteVariables(instruction, variableValues);
  const prompt = customPromptOverride
    ? substituteVariables(customPromptOverride, variableValues)
    : assemblePrompt({
        instruction,
        dataType,
        dataTypeConfig,
        customExplanation,
        variableValues,
      });

  const raw = await callGleanChat(prompt, token, userInstruction);
  const parsed = parseElementResponse(raw, dataType);
  return {
    data: parsed.data,
    error: parsed.error,
    rawPrompt: prompt,
    rawResponse: raw,
  };
}
