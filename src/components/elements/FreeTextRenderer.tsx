import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { FreeTextResult } from '@/lib/types/data-types';

interface Props {
  data: FreeTextResult;
}

export default function FreeTextRenderer({ data }: Props) {
  if (!data.content.trim()) return null;

  return (
    <div className="element-prose">
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{data.content}</ReactMarkdown>
    </div>
  );
}
