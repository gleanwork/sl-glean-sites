import type { PeopleGridResult } from '@/lib/types/data-types';
import Avatar from '@/components/ui/Avatar';

interface Props {
  data: PeopleGridResult;
}

export default function PeopleGridRenderer({ data }: Props) {
  if (!data.people.length) return null;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {data.people.map((person) => {
          const Wrapper = person.url ? 'a' : 'div';
          const wrapperProps = person.url
            ? { href: person.url, target: '_blank' as const, rel: 'noopener noreferrer' }
            : {};
          return (
            <Wrapper
              key={person.id}
              {...wrapperProps}
              className={`flex items-center gap-3 p-2 rounded-lg hover:bg-surface-tertiary/50 transition-colors no-underline ${person.url ? 'cursor-pointer' : 'cursor-default'}`}
            >
              <Avatar initials={person.initials} color={person.color} size="lg" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-heading truncate" title={person.name}>{person.name}</p>
                <p className="text-[11px] text-muted truncate" title={person.role}>
                  {person.role}{person.department ? ` · ${person.department}` : ''}
                </p>
                {person.email && (
                  <span className="text-[11px] text-accent truncate block">
                    {person.email}
                  </span>
                )}
              </div>
            </Wrapper>
          );
        })}
    </div>
  );
}
