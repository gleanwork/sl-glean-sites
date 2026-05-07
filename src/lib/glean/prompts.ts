import type { DataType, DataTypeConfig } from '@/lib/types/data-types';
import { dataTypeRegistry } from '@/lib/data-types/registry';
import { substituteVariables } from '@/lib/utils/variables';

/**
 * Assemble the full prompt for a single element.
 * Substitutes variables, wraps with data type instructions and JSON schema.
 */
export function assemblePrompt(params: {
  instruction: string;
  dataType: DataType;
  dataTypeConfig: DataTypeConfig;
  customExplanation?: string;
  variableValues: Record<string, string>;
}): string {
  const { instruction, dataType, dataTypeConfig, customExplanation, variableValues } = params;

  const definition = dataTypeRegistry[dataType];
  const substituted = substituteVariables(instruction, variableValues);

  // Build config-specific hints
  const configHints = buildConfigHints(dataTypeConfig);

  const parts: string[] = [substituted];

  if (customExplanation) {
    parts.push('');
    parts.push(customExplanation);
  }

  if (configHints) {
    parts.push('');
    parts.push(configHints);
  }

  parts.push('');
  parts.push(
    `Respond ONLY with a JSON object matching this schema. Do not fabricate data.` +
    ` ${definition.explanation}`,
  );

  parts.push('');
  parts.push(`Schema:`);
  parts.push(definition.jsonExample);

  return parts.join('\n');
}

export function buildConfigHints(config: DataTypeConfig): string | null {
  switch (config.type) {
    case 'table': {
      const hints: string[] = [];
      if (config.columns?.length) {
        hints.push(`Use these column names: ${config.columns.join(', ')}`);
      }
      return hints.length ? hints.join('\n') : null;
    }
    case 'bar_graph': {
      const hints: string[] = [];
      if (config.xAxisLabel) hints.push(`X-axis label: "${config.xAxisLabel}"`);
      if (config.yAxisLabel) hints.push(`Y-axis label: "${config.yAxisLabel}"`);
      return hints.length ? hints.join('\n') : null;
    }
    case 'pie_chart': {
      if (config.maxSlices) {
        return `Limit to ${config.maxSlices} slices maximum.`;
      }
      return null;
    }
    case 'line_graph': {
      const hints: string[] = [];
      if (config.xAxisLabel) hints.push(`X-axis label: "${config.xAxisLabel}"`);
      if (config.yAxisLabel) hints.push(`Y-axis label: "${config.yAxisLabel}"`);
      return hints.length ? hints.join('\n') : null;
    }
    case 'document_list': {
      if (config.app) {
        return `Focus on documents from: ${config.app}`;
      }
      return null;
    }
    case 'ticket_list': {
      if (config.app) {
        return `Focus on tickets from: ${config.app}`;
      }
      return null;
    }
    default:
      return null;
  }
}
