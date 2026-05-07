import type { ListResult } from '@/lib/types/data-types';
import ListRenderer from './ListRenderer';

interface Props {
  data: ListResult;
}

export default function BulletedListRenderer({ data }: Props) {
  return <ListRenderer data={data} variant="bulleted" />;
}
