import fs from 'fs';

let code = fs.readFileSync('src/pages/AdminRSVP.tsx', 'utf8');

// The reorderable list code for weddingParty
const listPattern = /<DragDropContext onDragEnd=\{onPartyDragEnd\}>[\s\S]*?<\/DragDropContext>/g;

const replacement = `<DragDropContext onDragEnd={onPartyDragEnd}>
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
                            </DragDropContext>`;

// Also replace the button for adding member to match the new button style
const buttonPattern = /<button onClick=\{\(\) => setSettings\(\{\.\.\.settings, weddingParty: \[\.\.\.\(settings\.weddingParty \|\| \[\]\), \{ id: `member-\$\{Date\.now\(\)\}`, name: '', role: '', description: '', image: '' \}\] \}\)\} className="text-xs uppercase tracking-widest text-white bg-slate-900 px-4 py-2 rounded-sm transition-transform active:scale-95">\+ Add Member<\/button>/g;

const buttonReplacement = `<Button 
                              onClick={() => setSettings({...settings, weddingParty: [...(settings.weddingParty || []), { id: \`member-\${Date.now()}\`, name: '', role: '', description: '', image: '' }]})}
                              variant="outline" 
                              className="w-full py-8 border-dashed border-2 hover:border-orange-400 hover:text-orange-500 transition-all text-xs uppercase tracking-widest font-bold"
                            >
                              + Add Wedding Party Member
                            </Button>`;

let matchCount = 0;
code = code.replace(listPattern, () => {
    matchCount++;
    return replacement;
});

let btnCount = 0;
code = code.replace(buttonPattern, () => {
    btnCount++;
    return buttonReplacement;
});

console.log('Replaced', matchCount, 'lists and', btnCount, 'buttons');

fs.writeFileSync('src/pages/AdminRSVP.tsx', code);
