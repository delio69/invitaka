import fs from 'fs';
let code = fs.readFileSync('src/pages/AdminRSVP.tsx', 'utf8');

const targetStart = "{activeSettingsTab === 'Story' && (\\s*<div className=\"space-y-4\">)";
const targetEnd = "\\{activeSettingsTab === 'Ceremony' && \\(";

// That regex to match EVERYTHING between 'Story' && ( and 'Ceremony' && ( will be huge.
// Let's just do it manually with strings.
let startIndex = code.indexOf("{activeSettingsTab === 'Story' && (");
let endIndex = code.indexOf("{activeSettingsTab === 'Ceremony' && (");

const replacement = `{activeSettingsTab === 'Story' && (
  <div className="space-y-4">
    <DraggableSectionList
      order={settings.storyOrder || ['story', 'buddies', 'parallax']}
      onOrderChange={(newOrder) => setSettings({...settings, storyOrder: newOrder})}
      sections={{
        story: {
          id: 'story',
          title: (
            <input 
              className="font-serif text-xl bg-transparent border-0 border-b border-transparent hover:border-slate-200 focus:border-orange-400 outline-none w-full max-w-[350px]" 
              value={settings.storySectionTitle || "Section 1: Story Section"} 
              onChange={e => setSettings({...settings, storySectionTitle: e.target.value})} 
            />
          ),
          content: (
            <div className="space-y-4">
               <div className="space-y-1">
                  <label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Section Header</label>
                  <input placeholder="Our Story" className="w-full border-b border-slate-100 p-2 bg-transparent" value={settings.storyTitle || ""} onChange={e => setSettings({...settings, storyTitle: e.target.value})} />
               </div>
               <div className="space-y-1">
                  <label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Main Content</label>
                  <textarea className="w-full border-b border-slate-100 p-2 bg-transparent min-h-[100px]" value={settings.storyContent || ""} onChange={e => setSettings({...settings, storyContent: e.target.value})} />
               </div>
               <ImageUploadInput 
                  label="Story Image" 
                  value={settings.storyImage} 
                  onChange={url => setSettings({...settings, storyImage: url})} 
                  mediaLibrary={settings.mediaLibrary}
                  onMediaLibraryUpdate={addToMediaLibrary}
               />
            </div>
          )
        },
        buddies: {
          id: 'buddies',
          title: (
            <input 
              className="font-serif text-xl bg-transparent border-0 border-b border-transparent hover:border-slate-200 focus:border-orange-400 outline-none w-full max-w-[350px]" 
              value={settings.buddiesSectionTitle || "Section 2: Buddies Section"} 
              onChange={e => setSettings({...settings, buddiesSectionTitle: e.target.value})} 
            />
          ),
          content: (
            <div className="space-y-4">
               <div className="space-y-1">
                  <label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Buddies Title</label>
                  <input placeholder="Our Buddies" className="w-full border-b border-slate-100 p-2 bg-transparent" value={settings.buddiesTitle || ''} onChange={e => setSettings({...settings, buddiesTitle: e.target.value})} />
               </div>
               <MultiImageUploadInput 
                  label="Buddies Images" 
                  value={settings.buddiesImages || []} 
                  onChange={urls => setSettings({...settings, buddiesImages: urls})} 
                  mediaLibrary={settings.mediaLibrary}
                  onMediaLibraryUpdate={addToMediaLibrary}
               />
            </div>
          )
        },
        parallax: {
          id: 'parallax',
          title: (
            <input 
              className="font-serif text-xl bg-transparent border-0 border-b border-transparent hover:border-slate-200 focus:border-orange-400 outline-none w-full max-w-[350px]" 
              value={settings.parallaxSectionTitle || "Section 3: Bottom Parallax Sections"} 
              onChange={e => setSettings({...settings, parallaxSectionTitle: e.target.value})} 
            />
          ),
          content: (
            <div className="space-y-4">
               <div className="space-y-4 p-4 border border-slate-100 rounded-sm">
                  <h5 className="text-[10px] uppercase tracking-widest text-slate-400 font-bold mb-2">Parallax 1</h5>
                  <input placeholder="Text (e.g. He Proposed)" className="w-full border-b border-slate-100 p-2 bg-transparent mb-2" value={settings.proposedTitle || ''} onChange={e => setSettings({...settings, proposedTitle: e.target.value})} />
                  <ImageUploadInput 
                     label="Image" 
                     value={settings.proposedImage} 
                     onChange={url => setSettings({...settings, proposedImage: url})} 
                     mediaLibrary={settings.mediaLibrary}
                     onMediaLibraryUpdate={addToMediaLibrary}
                  />
               </div>
               <div className="space-y-4 p-4 border border-slate-100 rounded-sm">
                  <h5 className="text-[10px] uppercase tracking-widest text-slate-400 font-bold mb-2">Parallax 2</h5>
                  <input placeholder="Text (e.g. She Said Yes!)" className="w-full border-b border-slate-100 p-2 bg-transparent mb-2" value={settings.saidYesTitle || ''} onChange={e => setSettings({...settings, saidYesTitle: e.target.value})} />
                  <ImageUploadInput 
                     label="Image" 
                     value={settings.saidYesImage} 
                     onChange={url => setSettings({...settings, saidYesImage: url})} 
                     mediaLibrary={settings.mediaLibrary}
                     onMediaLibraryUpdate={addToMediaLibrary}
                  />
               </div>
            </div>
          )
        }
      }}
    />
  </div>
)}
`;

code = code.substring(0, startIndex) + replacement + code.substring(endIndex);
fs.writeFileSync('src/pages/AdminRSVP.tsx', code);
