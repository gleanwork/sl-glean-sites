import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Bot } from 'lucide-react';
import type { GleanAgentResult } from '@/lib/types/data-types';

interface Props {
  data: GleanAgentResult;
}

export default function GleanAgentRenderer({ data }: Props) {
  return (
    <div className="space-y-3">
      {data.agentName && (
        <div className="flex items-center gap-1.5 text-[11px] text-faint">
          <Bot className="w-3 h-3" />
          <span>Powered by <span className="font-medium text-muted">{data.agentName}</span></span>
        </div>
      )}
      <div className="element-prose">
        <ReactMarkdown remarkPlugins={[remarkGfm]}>{data.content}</ReactMarkdown>
      </div>
    </div>
  );
}
