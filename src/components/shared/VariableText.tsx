import { parseVariableSegments, toTitleCase, getVariableColor } from '@/lib/utils/variables';

interface VariableTextProps {
  text: string;
  values?: Record<string, string>;
  /** Site-wide ordered variable names, used for stable color assignment */
  allVariableNames?: string[];
  className?: string;
}

/**
 * Renders text with [[variable]] syntax as styled inline pills.
 *
 * - Unresolved variables: color-coded pill with Title Case name
 * - Resolved variables: color-coded pill with substituted value
 */
export default function VariableText({ text, values, allVariableNames = [], className }: VariableTextProps) {
  const segments = parseVariableSegments(text, values);

  const hasVariables = segments.some((s) => s.type === 'variable');
  if (!hasVariables) {
    return <span className={className}>{text}</span>;
  }

  return (
    <span className={className}>
      {segments.map((seg, i) => {
        if (seg.type === 'text') {
          return <span key={i}>{seg.content}</span>;
        }

        const color = getVariableColor(seg.content, allVariableNames);
        const isResolved = seg.resolvedValue !== undefined && seg.resolvedValue !== '';

        if (isResolved) {
          return (
            <span
              key={i}
              className={`inline-flex items-center px-1.5 py-0.5 mx-0.5 rounded-md ${color.bg} ${color.text} font-semibold align-baseline`}
              title={`${toTitleCase(seg.content)}: ${seg.resolvedValue}`}
            >
              {seg.resolvedValue}
            </span>
          );
        }

        return (
          <span
            key={i}
            className={`inline-flex items-center px-1.5 py-0.5 mx-0.5 rounded-md ${color.bg} ${color.text} font-medium border ${color.border} align-baseline`}
            title={`Variable: ${seg.content}`}
          >
            {toTitleCase(seg.content)}
          </span>
        );
      })}
    </span>
  );
}
