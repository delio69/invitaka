const fs = require('fs');

let content = fs.readFileSync('src/pages/AdminRSVP.tsx', 'utf-8');

// 1. Update addCustomSection to include blocks
content = content.replace(
  /const newSection = \{ id: \`sec-\$\{Date\.now\(\)\}\`, sectionTitle: 'New Section', titleHeader: '', backgroundImage: '' \};/g,
  `const newSection = { id: \`sec-\${Date.now()}\`, sectionTitle: 'New Section', titleHeader: '', backgroundImage: '', blocks: [] };`
);

// 2. Replace blocks part
const sectionsRegex = /(\{settings\.([a-zA-Z]+)CustomSections\.map\(\(section: any, idx: number\) => \([\s\S]*?onMediaLibraryUpdate=\{addToMediaLibrary\}\s*\/>)(\s*)<\/div>\s*\)\)\}\s*<\/div>/g;

content = content.replace(sectionsRegex, (match, prefix, sectionName, spaces) => {
  return `${prefix}

                                 <div className="pt-4 border-t border-slate-100 mt-4">
                                    <h5 className="text-[10px] uppercase tracking-widest text-slate-400 font-bold mb-3">Blocks</h5>
                                    <div className="space-y-3 mb-4">
                                      {section.blocks?.map((block: any, blockIdx: number) => (
                                        <div key={block.id} className="p-4 bg-white border border-slate-200 rounded-sm relative group">
                                          <button 
                                            onClick={() => {
                                              const newSections = [...settings[sectionName + 'CustomSections' as keyof typeof settings] as any[]];
                                              newSections[idx].blocks = section.blocks.filter((b: any) => b.id !== block.id);
                                              setSettings({...settings, [sectionName + 'CustomSections']: newSections});
                                            }}
                                            className="absolute top-2 right-2 flex items-center justify-center p-1 bg-white opacity-0 group-hover:opacity-100 text-slate-400 hover:text-red-500 rounded-full border border-slate-100 shadow-sm transition-all"
                                          >
                                            <Trash size={14} />
                                          </button>
                                          <div className="text-[10px] uppercase tracking-widest text-slate-400 font-bold mb-2">{block.type} Block</div>
                                          
                                          {block.type === 'Text' && (
                                            <textarea className="w-full border-b border-slate-100 p-2 text-sm bg-transparent outline-none focus:border-orange-400" value={block.content || ''} onChange={e => {
                                              const newSections = [...settings[sectionName + 'CustomSections' as keyof typeof settings] as any[]];
                                              newSections[idx].blocks[blockIdx].content = e.target.value;
                                              setSettings({...settings, [sectionName + 'CustomSections']: newSections});
                                            }} placeholder="Enter text content..." />
                                          )}
                                          {block.type === 'Date' && (
                                            <input type="date" className="w-full border-b border-slate-100 p-2 text-sm bg-transparent outline-none focus:border-orange-400" value={block.content || ''} onChange={e => {
                                              const newSections = [...settings[sectionName + 'CustomSections' as keyof typeof settings] as any[]];
                                              newSections[idx].blocks[blockIdx].content = e.target.value;
                                              setSettings({...settings, [sectionName + 'CustomSections']: newSections});
                                            }} />
                                          )}
                                          {block.type === 'Image' && (
                                            <ImageUploadInput 
                                              label="" 
                                              value={block.content || ""} 
                                              onChange={url => {
                                                const newSections = [...settings[sectionName + 'CustomSections' as keyof typeof settings] as any[]];
                                                newSections[idx].blocks[blockIdx].content = url;
                                                setSettings({...settings, [sectionName + 'CustomSections']: newSections});
                                              }} 
                                              mediaLibrary={settings.mediaLibrary}
                                              onMediaLibraryUpdate={addToMediaLibrary}
                                            />
                                          )}
                                        </div>
                                      ))}
                                      {(!section.blocks || section.blocks.length === 0) && (
                                        <div className="text-xs text-slate-400 py-2">No blocks added yet.</div>
                                      )}
                                    </div>
                                    <div className="flex gap-2">
                                      {['Text', 'Date', 'Image'].map(blockType => (
                                        <button key={blockType} onClick={() => {
                                          const newSections = [...settings[sectionName + 'CustomSections' as keyof typeof settings] as any[]];
                                          newSections[idx].blocks = [...(section.blocks || []), { id: \`block-\${Date.now()}-\${Math.random().toString(36).substr(2, 5)}\`, type: blockType, content: '' }];
                                          setSettings({...settings, [sectionName + 'CustomSections']: newSections});
                                        }} className="px-3 py-1 bg-slate-200 hover:bg-slate-300 text-[10px] uppercase tracking-widest font-bold rounded-sm transition-colors text-slate-700">
                                          + {blockType}
                                        </button>
                                      ))}
                                    </div>
                                 </div>
                              </div>
                            ))}
                          </div>`;
});

fs.writeFileSync('src/pages/AdminRSVP.tsx', content);
