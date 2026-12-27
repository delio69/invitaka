import fs from 'fs';

let code = fs.readFileSync('src/pages/AdminRSVP.tsx', 'utf8');

const target = `                             <DragDropContext onDragEnd={onPartyDragEnd}>
                               <Droppable droppableId="wedding-party">
                                 {(provided) => (
                                   <div {...provided.droppableProps} ref={provided.innerRef} className="space-y-3">
                                     {settings.weddingParty && settings.weddingParty.map((member, index) => (
                                       <DraggableComponent key={member.id || index.toString()} draggableId={member.id || index.toString()} index={index}>
                                         {(provided: any) => (
                                           <div 
                                             ref={provided.innerRef}
                                             {...provided.draggableProps}
                                             className="flex items-start gap-3 p-4 border border-slate-100 rounded-sm bg-slate-50/50 group"
                                           >
                                             <div {...provided.dragHandleProps} className="mt-1 text-slate-300 hover:text-slate-500 cursor-grab active:cursor-grabbing">
                                               <GripVertical size={20} />
                                             </div>
                                             <div className="flex-1 space-y-4">
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                                  <input placeholder="Name" className="p-2 border-b bg-transparent" value={member.name || ''} onChange={e => {
                                    const updated = [...settings.weddingParty];
                                    updated[index].name = e.target.value;
                                    setSettings({...settings, weddingParty: updated});
                                  }} />
                                  <input placeholder="Role" className="p-2 border-b bg-transparent" value={member.role || ''} onChange={e => {
                                    const updated = [...settings.weddingParty];
                                    updated[index].role = e.target.value;
                                    setSettings({...settings, weddingParty: updated});
                                  }} />
                                  <input placeholder="Description" className="p-2 border-b bg-transparent" value={member.description || ''} onChange={e => {
                                    const updated = [...settings.weddingParty];
                                    updated[index].description = e.target.value;
                                    setSettings({...settings, weddingParty: updated});
                                  }} />
                                </div>
                                <div className="flex items-start justify-between gap-4">
                                  <div className="flex-1">
                                    <ImageUploadInput 
                                      label="Image" 
                                      value={member.image || ''} 
                                      onChange={url => {
                                        const updated = [...settings.weddingParty];
                                        updated[index].image = url;
                                        setSettings({...settings, weddingParty: updated});
                                      }} 
                                      mediaLibrary={settings.mediaLibrary}
                                      onMediaLibraryUpdate={addToMediaLibrary}
                                    />
                                  </div>
                                  <button onClick={() => {
                                    const updated = settings.weddingParty.filter((_, i) => i !== index);
                                    setSettings({...settings, weddingParty: updated});
                                  }} className="text-orange-500 text-xs px-2 py-1 hover:bg-orange-50 mt-6 rounded-sm transition-colors uppercase tracking-wider font-bold">Remove</button>
                                </div>
                             </div>
                                           </div>
                                         )}
                                       </DraggableComponent>
                                     ))}
                                     {provided.placeholder}
                                   </div>
                                 )}
                               </Droppable>
                             </DragDropContext>
                            <button onClick={() => setSettings({...settings, weddingParty: [...(settings.weddingParty || []), { id: \`member-\${Date.now()}\`, name: '', role: '', description: '', image: '' }]})} className="text-xs uppercase tracking-widest text-white bg-slate-900 px-4 py-2 rounded-sm transition-transform active:scale-95">+ Add Member</button>`;

const replacement = `                            <DragDropContext onDragEnd={onPartyDragEnd}>
                              <Droppable droppableId="wedding-party">
                                {(provided) => (
                                  <div {...provided.droppableProps} ref={provided.innerRef} className="space-y-4">
                                    {(settings.weddingParty || []).map((member: any, index: number) => (
                                      <DraggableComponent key={member.id || index.toString()} draggableId={member.id || index.toString()} index={index}>
                                        {(provided: any) => (
                                          <div 
                                            ref={provided.innerRef}
                                            {...provided.draggableProps}
                                            className="flex flex-col p-6 border border-slate-200 rounded-sm bg-white relative group shadow-sm mb-4"
                                          >
                                            <div className="flex justify-between items-center mb-4 pb-2 border-b border-slate-50">
                                              <div {...provided.dragHandleProps} className="flex items-center gap-2 text-slate-300 hover:text-slate-500 cursor-grab active:cursor-grabbing">
                                                <GripVertical size={18} />
                                                <span className="text-[10px] uppercase font-bold tracking-widest text-slate-400">Member #\${index + 1}</span>
                                              </div>
                                              <button 
                                                onClick={() => {
                                                  if(confirm('Delete this member?')) {
                                                    const updated = (settings.weddingParty || []).filter((_: any, i: number) => i !== index);
                                                    setSettings({...settings, weddingParty: updated});
                                                  }
                                                }}
                                                className="text-red-500 hover:text-red-700 transition-colors"
                                              >
                                                <Trash size={16} />
                                              </button>
                                            </div>

                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                              <div className="space-y-4">
                                                <ImageUploadInput 
                                                  label="Member Photograph" 
                                                  value={member.image || ""} 
                                                  onChange={url => {
                                                    const updated = [...settings.weddingParty];
                                                    updated[index].image = url;
                                                    setSettings({...settings, weddingParty: updated});
                                                  }} 
                                                  mediaLibrary={settings.mediaLibrary}
                                                  onMediaLibraryUpdate={addToMediaLibrary}
                                                />
                                              </div>

                                              <div className="space-y-6">
                                                <div className="space-y-2">
                                                  <label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Full Name</label>
                                                  <input 
                                                    placeholder="e.g. Michael Smith"
                                                    className="w-full border-b border-slate-200 p-2 bg-transparent outline-none focus:border-orange-400 transition-colors" 
                                                    value={member.name || ""} 
                                                    onChange={e => {
                                                      const updated = [...settings.weddingParty];
                                                      updated[index].name = e.target.value;
                                                      setSettings({...settings, weddingParty: updated});
                                                    }} 
                                                  />
                                                </div>

                                                <div className="space-y-2">
                                                  <label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Role / Title</label>
                                                  <input 
                                                    placeholder="e.g. Best Man"
                                                    className="w-full border-b border-slate-200 p-2 bg-transparent outline-none focus:border-orange-400 transition-colors" 
                                                    value={member.role || ""} 
                                                    onChange={e => {
                                                      const updated = [...settings.weddingParty];
                                                      updated[index].role = e.target.value;
                                                      setSettings({...settings, weddingParty: updated});
                                                    }} 
                                                  />
                                                </div>

                                                <div className="space-y-2">
                                                  <label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Short Description</label>
                                                  <textarea 
                                                    placeholder="A short blurb about them..." 
                                                    className="w-full border border-slate-200 p-3 bg-slate-100 min-h-[100px] outline-none rounded-sm text-sm text-slate-600 focus:bg-white focus:border-orange-400 transition-all" 
                                                    value={member.description || ""} 
                                                    onChange={e => {
                                                      const updated = [...settings.weddingParty];
                                                      updated[index].description = e.target.value;
                                                      setSettings({...settings, weddingParty: updated});
                                                    }} 
                                                  />
                                                </div>
                                              </div>
                                            </div>
                                          </div>
                                        )}
                                      </DraggableComponent>
                                    ))}
                                    {provided.placeholder}
                                  </div>
                                )}
                              </Droppable>
                            </DragDropContext>

                            <Button 
                              onClick={() => setSettings({...settings, weddingParty: [...(settings.weddingParty || []), { id: \`member-\${Date.now()}\`, name: '', role: '', description: '', image: '' }]})}
                              variant="outline" 
                              className="w-full py-8 border-dashed border-2 hover:border-orange-400 hover:text-orange-500 transition-all text-xs uppercase tracking-widest font-bold"
                            >
                              + Add Wedding Party Member
                            </Button>`;

if (code.includes(target)) {
  code = code.replace(target, replacement);
  fs.writeFileSync('src/pages/AdminRSVP.tsx', code);
  console.log('Successfully updated AdminRSVP.tsx for Party tab members');
} else {
  console.error('Target not found in AdminRSVP.tsx');
  // Log a bit of the code to see what's wrong
  const index = code.indexOf('<DragDropContext onDragEnd={onPartyDragEnd}>');
  if (index !== -1) {
      console.log('Found DragDropContext at', index);
      console.log('Context:', code.substring(index, index + 200));
  } else {
      console.log('Could not even find DragDropContext');
  }
}
