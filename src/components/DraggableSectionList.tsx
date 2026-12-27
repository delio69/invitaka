import React from 'react';
import { DragDropContext, Droppable, Draggable, DropResult } from '@hello-pangea/dnd';
import { GripVertical } from 'lucide-react';

export function DraggableSectionList({ 
  order, 
  onOrderChange, 
  sections,
  containerClassName = "space-y-8"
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

  const [collapsedSections, setCollapsedSections] = React.useState<Record<string, boolean>>({});
  
  const toggleCollapse = (id: string) => {
    setCollapsedSections(prev => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <DragDropContext onDragEnd={handleDragEnd}>
      <Droppable droppableId="draggable-sections">
        {(provided) => (
          <div {...provided.droppableProps} ref={provided.innerRef} className={containerClassName}>
            {order.map((key, idx) => {
              const section = sections[key];
              if (!section) return null;
              const isCollapsed = !!collapsedSections[section.id];
              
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
                        className="p-4 flex items-center gap-3 cursor-grab bg-slate-50/50 hover:bg-slate-50 border-b border-slate-100 rounded-t-sm"
                        {...provided.dragHandleProps}
                      >
                        <GripVertical className="text-slate-300 w-4 h-4 cursor-grab" />
                        <div className="flex-1" onClick={() => toggleCollapse(section.id)}>
                          {section.title}
                        </div>
                        <button type="button" onClick={() => toggleCollapse(section.id)}>
                           {isCollapsed ? "▼" : "▲"}
                        </button>
                      </div>
                      
                      {!isCollapsed && (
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
