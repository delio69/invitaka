import React from 'react';
import { DragDropContext, Droppable, Draggable, DropResult } from '@hello-pangea/dnd';
import { GripVertical, ChevronDown } from 'lucide-react';

interface SectionAccordionItemContextValue {
  isExpanded: boolean;
  toggle: () => void;
}

const SectionAccordionContext = React.createContext<SectionAccordionItemContextValue | null>(null);

export function useSectionAccordionItem() {
  return React.useContext(SectionAccordionContext);
}

export function DraggableSectionList({
  order,
  onOrderChange,
  sections,
  containerClassName = "space-y-4"
}: {
  order: string[],
  onOrderChange: (newOrder: string[]) => void,
  sections: Record<string, { id: string, title: React.ReactNode, content: React.ReactNode }>,
  containerClassName?: string
}) {
  const handleDragEnd = (result: DropResult) => {
    if (!result.destination) return;
    const sourceIdx = result.source.index;
    const destIdx = result.destination.index;

    const newOrder = Array.from(order);
    const [removed] = newOrder.splice(sourceIdx, 1);
    newOrder.splice(destIdx, 0, removed);
    onOrderChange(newOrder);
  };

  // Always start collapsed on mount / page refresh (never persisted)
  const [expandedSections, setExpandedSections] = React.useState<Record<string, boolean>>({});

  const toggleExpand = (id: string) => {
    setExpandedSections(prev => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <DragDropContext onDragEnd={handleDragEnd}>
      <Droppable droppableId="draggable-sections">
        {(provided) => (
          <div {...provided.droppableProps} ref={provided.innerRef} className={containerClassName}>
            {order.map((key, idx) => {
              const section = sections[key];
              if (!section) return null;
              const isExpanded = !!expandedSections[section.id];

              return (
                // @ts-ignore
                <Draggable key={section.id} draggableId={section.id} index={idx}>
                  {(provided) => (
                    <div
                      ref={provided.innerRef}
                      {...provided.draggableProps}
                      className="bg-white border border-slate-200 rounded-sm shadow-sm transition-all hover:shadow-md relative"
                    >
                      <div
                        role="button"
                        tabIndex={0}
                        aria-expanded={isExpanded}
                        onClick={() => toggleExpand(section.id)}
                        onKeyDown={(e) => {
                          if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                            e.preventDefault();
                            toggleExpand(section.id);
                          }
                        }}
                        className={`p-4 flex items-center gap-3 cursor-pointer select-none bg-slate-50/50 hover:bg-slate-100/70 transition-colors ${
                          isExpanded ? 'border-b border-slate-200/80 rounded-t-sm' : 'rounded-sm'
                        }`}
                      >
                        <div
                          {...provided.dragHandleProps}
                          onClick={(e) => e.stopPropagation()}
                          title="Drag to reorder"
                          className="p-1 -ml-1 text-slate-300 hover:text-slate-600 cursor-grab active:cursor-grabbing shrink-0 transition-colors"
                        >
                          <GripVertical className="w-4 h-4" />
                        </div>

                        <div className="flex-1 min-w-0">
                          <SectionAccordionContext.Provider
                            value={{ isExpanded, toggle: () => toggleExpand(section.id) }}
                          >
                            {section.title}
                          </SectionAccordionContext.Provider>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleExpand(section.id);
                          }}
                          aria-label={isExpanded ? 'Collapse section' : 'Expand section'}
                          aria-expanded={isExpanded}
                          className="p-1 rounded-sm text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors shrink-0 cursor-pointer"
                        >
                          <ChevronDown
                            className={`w-4 h-4 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`}
                          />
                        </button>
                      </div>

                      {isExpanded && (
                        <div className="p-6">
                          {section.content}
                        </div>
                      )}
                    </div>
                  )}
                </Draggable>
              );
            })}
            {provided.placeholder}
          </div>
        )}
      </Droppable>
    </DragDropContext>
  );
}
