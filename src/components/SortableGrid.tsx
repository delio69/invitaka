import React from 'react';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragOverlay,
  defaultDropAnimationSideEffects,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  rectSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Pencil, Trash, GripVertical, Plus } from 'lucide-react';

interface SortableItemProps {
  key?: React.Key;
  id: string;
  item: any;
  blockType: string;
  imageShape?: string;
  onEdit: () => void;
  onDelete: () => void;
  roleDisplay: string;
}

export function SortableItem({ id, item, blockType, imageShape, onEdit, onDelete, roleDisplay }: SortableItemProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
    over,
  } = useSortable({ id });

  const isActiveDropTarget = over && over.id === id && !isDragging;

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 50 : undefined,
  };

  return (
    <div 
      ref={setNodeRef} 
      style={style}
      className={`group/item relative bg-white border p-2.5 text-center space-y-2 shadow-2xs rounded-xl transition-all duration-200 ${
        isDragging 
          ? 'opacity-0 scale-95' 
          : isActiveDropTarget 
            ? 'border-orange-500 ring-2 ring-orange-200 scale-105 z-10'
            : 'opacity-100 hover:shadow-md hover:border-orange-300 border-slate-150/60'
      }`}
    >
      {/* Drag Handle Icon - Appears on hover */}
      <div 
        {...attributes} 
        {...listeners} 
        className="absolute top-1 left-1 p-1 text-slate-300 hover:text-slate-600 cursor-grab active:cursor-grabbing z-30 opacity-0 group-hover/item:opacity-100 transition-opacity"
      >
        <GripVertical size={12} />
      </div>

      <div 
        className={`mx-auto w-12 h-12 bg-slate-50 border border-slate-100 overflow-hidden relative ${blockType === 'carousel' ? 'rounded-xl' : imageShape === 'circle' ? 'rounded-full' : imageShape === 'rounded' ? 'rounded-xl' : 'rounded-md'}`}
      >
        {item.image ? (
          <img src={item.image} className="w-full h-full object-cover select-none pointer-events-none" referrerPolicy="no-referrer" />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-slate-350 select-none">
             <span className="text-[10px]">No Photo</span>
          </div>
        )}
        
        {/* Action buttons overlay - High Z-index ensures they catch clicks */}
        {!isDragging && (
          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover/item:opacity-100 transition-opacity flex items-center justify-center gap-1 z-20">
             <button 
               type="button"
               onClick={(e) => {
                 e.preventDefault();
                 e.stopPropagation();
                 onEdit();
               }} 
               className="p-1.5 bg-white rounded-md text-slate-900 hover:bg-slate-50 transition shadow-sm pointer-events-auto"
             >
               <Pencil size={11} />
             </button>
             <button 
               type="button"
               onClick={(e) => {
                 e.preventDefault();
                 e.stopPropagation();
                 onDelete();
               }}
               className="p-1.5 bg-white rounded-md text-red-500 hover:bg-red-50 transition shadow-sm pointer-events-auto"
             >
               <Trash size={11} />
             </button>
          </div>
        )}
      </div>
      
      <div className="space-y-0.5 select-none">
         <p className="text-[10px] font-bold text-slate-800 truncate">{item.name || 'Member'}</p>
         <p className="text-[8px] uppercase tracking-widest text-slate-400 font-medium truncate">{roleDisplay}</p>
      </div>
    </div>
  );
}

// Separate component for the overlay to avoid recursion or complex state in parent
function ItemOverlay({ item, blockType, imageShape, roleDisplay }: any) {
    return (
        <div className="relative bg-white border border-orange-200 p-2.5 text-center space-y-2 shadow-xl rounded-xl ring-2 ring-orange-100 opacity-90 scale-105">
            <div className={`mx-auto w-12 h-12 bg-slate-50 border border-slate-100 overflow-hidden relative ${blockType === 'carousel' ? 'rounded-xl' : imageShape === 'circle' ? 'rounded-full' : imageShape === 'rounded' ? 'rounded-xl' : 'rounded-md'}`}>
                {item.image ? (
                    <img src={item.image} className="w-full h-full object-cover select-none pointer-events-none" referrerPolicy="no-referrer" />
                ) : (
                    <div className="w-full h-full flex items-center justify-center text-slate-350 select-none">
                        <span className="text-[10px]">No Photo</span>
                    </div>
                )}
            </div>
            <div className="space-y-0.5 select-none">
                <p className="text-[10px] font-bold text-slate-800 truncate">{item.name || 'Member'}</p>
                <p className="text-[8px] uppercase tracking-widest text-slate-400 font-medium truncate">{roleDisplay}</p>
            </div>
        </div>
    );
}

export function SortableGrid({ items, blockType, imageShape, onReorder, onEdit, onDelete, onAdd }: any) {
  const [activeId, setActiveId] = React.useState<string | null>(null);
  
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 5,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const handleDragStart = (event: any) => {
    setActiveId(event.active.id);
  };

  const handleDragEnd = (event: any) => {
    const { active, over } = event;

    if (over && active.id !== over.id) {
      const oldIndex = items.findIndex((item: any) => item.id === active.id);
      const newIndex = items.findIndex((item: any) => item.id === over.id);
      
      onReorder(arrayMove(items, oldIndex, newIndex));
    }

    setActiveId(null);
  };

  const activeItem = activeId ? items.find((item: any) => item.id === activeId) : null;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      <SortableContext items={items.map((it: any) => it.id)} strategy={rectSortingStrategy}>
        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
          {items.map((item: any, idx: number) => {
            const roleDisplay = item.role || item.category || item.group || 'Member';
            return (
              <SortableItem
                key={item.id}
                id={item.id}
                item={item}
                blockType={blockType}
                imageShape={imageShape}
                onEdit={() => onEdit(idx, item)}
                onDelete={() => onDelete(idx)}
                roleDisplay={roleDisplay}
              />
            );
          })}
          
          <button 
            type="button"
            onClick={onAdd}
            className="border-2 border-dashed border-slate-200 rounded-xl hover:border-orange-300 transition-colors flex flex-col items-center justify-center p-3 text-slate-350 hover:text-orange-500 gap-1 bg-slate-50/50 h-full"
          >
            <Plus size={14} />
            <span className="text-[8px] font-black uppercase tracking-widest leading-none">Add Item</span>
          </button>
        </div>
      </SortableContext>
      
      <DragOverlay dropAnimation={{
          sideEffects: defaultDropAnimationSideEffects({
            styles: {
              active: {
                opacity: '0.3',
              },
            },
          }),
        }}>
        {activeId && activeItem ? (
          <ItemOverlay 
            item={activeItem} 
            blockType={blockType} 
            imageShape={imageShape} 
            roleDisplay={activeItem.role || activeItem.category || activeItem.group || 'Member'} 
          />
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
