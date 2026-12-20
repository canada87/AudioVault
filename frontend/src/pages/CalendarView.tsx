import React, { useState, useMemo } from 'react';
import { Calendar, dateFnsLocalizer, type View } from 'react-big-calendar';
import {
  format,
  parse,
  startOfWeek,
  getDay,
  addDays,
  addMonths,
  addWeeks,
  isSameDay,
  isSameMonth,
  isSameWeek,
} from 'date-fns';
import { enUS } from 'date-fns/locale/en-US';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { fetchRecords } from '../api/records';
import type { AudioRecord } from '../api/records';
import { familyColor } from '../components/tagColors';
import { recordTitle } from '../lib/records';
import { Button, IconButton, PageHeader, Segmented } from '../components/ui';

const locales = { 'en-US': enUS };

const localizer = dateFnsLocalizer({
  format,
  parse,
  startOfWeek: (date: Date) => startOfWeek(date, { weekStartsOn: 0 }),
  getDay,
  locales,
});

interface CalendarEvent {
  id: number;
  title: string;
  start: Date;
  end: Date;
  resource: AudioRecord;
}

type CalView = 'month' | 'week' | 'day';

const VIEW_OPTIONS: { value: CalView; label: string }[] = [
  { value: 'month', label: 'Month' },
  { value: 'week', label: 'Week' },
  { value: 'day', label: 'Day' },
];

const STEP: Record<CalView, (d: Date, n: number) => Date> = { month: addMonths, week: addWeeks, day: addDays };
const SAME: Record<CalView, (a: Date, b: Date) => boolean> = {
  month: isSameMonth,
  week: (a, b) => isSameWeek(a, b, { weekStartsOn: 0 }),
  day: isSameDay,
};

export default function CalendarView(): React.ReactElement {
  const navigate = useNavigate();
  const [date, setDate] = useState(() => new Date());
  const [view, setView] = useState<CalView>('month');

  // Fetch all records without pagination for calendar
  const { data, isLoading } = useQuery({
    queryKey: ['records', 'calendar'],
    queryFn: () => fetchRecords({ limit: 1000 }),
    refetchInterval: 30000,
  });

  const events = useMemo<CalendarEvent[]>(() => {
    if (!data?.data) return [];
    return data.data.map((record) => {
      const start = new Date(record.recorded_at * 1000);
      const durationMs = (record.duration_seconds ?? 3600) * 1000;
      const end = new Date(start.getTime() + durationMs);
      const { base, title } = recordTitle(record);

      return {
        id: record.id,
        title: title ?? base,
        start,
        end,
        resource: record,
      };
    });
  }, [data]);

  // Colour by the family (parent folder) of the first tag; untagged events keep the default from index.css.
  const eventPropGetter = (event: CalendarEvent): { style?: React.CSSProperties } => {
    const tag = event.resource.tags?.[0];
    return tag ? { style: { '--c': familyColor(tag) } as React.CSSProperties } : {};
  };

  const title =
    view === 'day' ? format(date, 'EEEE d MMMM yyyy') : view === 'week' ? `Week of ${format(startOfWeek(date), 'd MMMM yyyy')}` : format(date, 'MMMM yyyy');
  const inRange = events.filter((e) => SAME[view](e.start, date)).length;
  const period = view === 'month' ? 'this month' : view === 'week' ? 'this week' : 'this day';

  return (
    <div className="flex flex-col h-full min-h-0">
      <PageHeader
        title={title}
        subtitle={`${inRange} recording${inRange === 1 ? '' : 's'} ${period}`}
        actions={
          <>
            <IconButton label={`Previous ${view}`} icon={ChevronLeft} onClick={() => setDate((d) => STEP[view](d, -1))} />
            <Button size="sm" onClick={() => setDate(new Date())}>
              Today
            </Button>
            <IconButton label={`Next ${view}`} icon={ChevronRight} onClick={() => setDate((d) => STEP[view](d, 1))} />
            <span className="ml-2">
              <Segmented label="Calendar view" value={view} options={VIEW_OPTIONS} onChange={setView} />
            </span>
          </>
        }
      />

      <div className="flex-1 min-h-[480px] px-8 pb-6">
        {isLoading ? (
          <div className="flex items-center justify-center h-40">
            <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" aria-label="Loading" />
          </div>
        ) : (
          <Calendar
            localizer={localizer}
            events={events}
            startAccessor="start"
            endAccessor="end"
            tooltipAccessor={(e: CalendarEvent) =>
              [e.title, e.resource.status, e.resource.tags?.map((t) => t.name).join(', ')].filter(Boolean).join(' · ')
            }
            onSelectEvent={(e: CalendarEvent) => navigate(`/recordings/${e.id}`)}
            eventPropGetter={eventPropGetter}
            views={['month', 'week', 'day']}
            view={view}
            onView={(v: View) => setView(v as CalView)}
            date={date}
            onNavigate={setDate}
            toolbar={false}
            popup
            style={{ height: '100%' }}
          />
        )}
      </div>
    </div>
  );
}
