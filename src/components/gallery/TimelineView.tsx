'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Photo } from './types';
import { cn } from '@/lib/utils';

export interface TimelineSection {
  id: string;
  key: string;
  label: string;
  shortLabel: string;
  year: string;
  photos: Photo[];
}

const MONTH_FORMATTER = new Intl.DateTimeFormat('ru-RU', {
  month: 'long',
  year: 'numeric',
});

const SHORT_MONTH_FORMATTER = new Intl.DateTimeFormat('ru-RU', {
  month: 'short',
  year: '2-digit',
});

function capitalize(str: string): string {
  if (!str) return str;
  return str.charAt(0).toUpperCase() + str.slice(1);
}

/**
 * Groups already-sorted photos into contiguous month/year sections.
 * Preserves the incoming order (date-desc or date-asc).
 */
export function groupPhotosByMonth(photos: Photo[]): TimelineSection[] {
  const sections: TimelineSection[] = [];
  let current: TimelineSection | null = null;

  for (const photo of photos) {
    const rawDate = photo.lastModified ? new Date(photo.lastModified) : null;
    const valid = rawDate !== null && !Number.isNaN(rawDate.getTime());

    const key = valid
      ? `${rawDate.getFullYear()}-${String(rawDate.getMonth() + 1).padStart(2, '0')}`
      : 'unknown';

    if (!current || current.key !== key) {
      const label = valid
        ? capitalize(MONTH_FORMATTER.format(rawDate).replace(/\s*г\.?$/i, ''))
        : 'Без даты';
      const shortLabel = valid
        ? capitalize(SHORT_MONTH_FORMATTER.format(rawDate).replace(/\s*г\.?$/i, ''))
        : '—';
      const year = valid ? String(rawDate.getFullYear()) : '';

      current = {
        id: `timeline-${key}`,
        key,
        label,
        shortLabel,
        year,
        photos: [],
      };
      sections.push(current);
    }

    current.photos.push(photo);
  }

  return sections;
}

interface TimelineViewProps {
  sections?: TimelineSection[];
  photos?: Photo[];
  renderSectionPhotos: (photos: Photo[]) => ReactNode;
}

export function TimelineView({ sections: providedSections, photos, renderSectionPhotos }: TimelineViewProps) {
  const sections = useMemo(
    () => providedSections ?? groupPhotosByMonth(photos ?? []),
    [providedSections, photos],
  );
  const [activeId, setActiveId] = useState<string>(() => sections[0]?.id ?? '');

  useEffect(() => {
    if (sections.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0 && visible[0].target.id) {
          setActiveId(visible[0].target.id);
        }
      },
      { rootMargin: '-12% 0px -70% 0px', threshold: 0 },
    );

    for (const section of sections) {
      const el = document.getElementById(section.id);
      if (el) observer.observe(el);
    }

    return () => observer.disconnect();
  }, [sections]);

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setActiveId(id);
  };

  // Show scrubber only when there are at least 2 sections.
  const showScrubber = sections.length >= 2;
  const activeSection = useMemo(
    () => sections.find((s) => s.id === activeId) ?? sections[0],
    [sections, activeId],
  );

  return (
    <div className="relative">
      <div className="space-y-8">
        {sections.map((section) => (
          <section
            key={section.id}
            id={section.id}
            className="scroll-mt-24"
            aria-label={section.label}
          >
            <div className="sticky top-0 z-20 mb-3 flex items-center gap-3 bg-[var(--bg)]/88 py-2 backdrop-blur-md">
              <h3
                className="text-lg sm:text-xl tracking-tight text-[var(--fg)] leading-none"
                style={{ fontFamily: 'var(--serif)' }}
              >
                {section.label}
              </h3>
              <span className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--obs-muted)]">
                {section.photos.length} фото
              </span>
              <span className="h-px flex-1 bg-[var(--rule)]" aria-hidden />
            </div>
            {renderSectionPhotos(section.photos)}
          </section>
        ))}
      </div>

      {showScrubber && (
        <nav
          aria-label="Шкала времени"
          className="fixed right-2.5 top-1/2 z-40 hidden -translate-y-1/2 flex-col items-end gap-1.5 sm:flex"
        >
          {activeSection && (
            <span className="pointer-events-none mb-1 rounded-full border border-[var(--amber-border)] bg-[var(--bg-elev)]/90 px-2.5 py-0.5 font-mono text-[11px] text-[var(--amber)] shadow-sm backdrop-blur-md">
              {activeSection.shortLabel}
            </span>
          )}
          <div className="flex flex-col items-end gap-1 rounded-full border border-[var(--rule)] bg-[var(--bg-elev)]/75 px-1.5 py-2 backdrop-blur-md">
            {sections.map((section) => {
              const isActive = section.id === activeId;
              return (
                <button
                  key={section.id}
                  type="button"
                  onClick={() => scrollToSection(section.id)}
                  title={`${section.label} (${section.photos.length})`}
                  aria-label={`Перейти к ${section.label}`}
                  aria-current={isActive ? 'location' : undefined}
                  className="group relative flex items-center justify-end py-0.5 pl-2"
                >
                  <span
                    className={cn(
                      'pointer-events-none mr-2 whitespace-nowrap rounded px-1.5 py-0.5 font-mono text-[11px] opacity-0 transition-opacity duration-150 group-hover:opacity-100',
                      'border border-[var(--rule)] bg-[var(--bg-elev)] text-[var(--fg)] shadow-sm',
                    )}
                  >
                    {section.shortLabel}
                  </span>
                  <span
                    className={cn(
                      'block rounded-full transition-all duration-150',
                      isActive
                        ? 'h-1.5 w-4 bg-[var(--amber)]'
                        : 'h-1.5 w-1.5 bg-[var(--obs-muted-dim)] group-hover:w-3 group-hover:bg-[var(--fg)]',
                    )}
                  />
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
}
