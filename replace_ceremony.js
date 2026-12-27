import fs from 'fs';
let code = fs.readFileSync('src/pages/AdminRSVP.tsx', 'utf8');

// I will just replace the inner contents of activeSettingsTab === 'Ceremony' with the new code
const startStr = "{activeSettingsTab === 'Ceremony' && (\\s*<div className=\"space-y-4\">\\s*)";
const endStr = "\\s*(?:</div>\\s*)\\)}\\s*\\{activeSettingsTab === 'Party' && \\(";

// That's risky via regex. Let's do string splitting.
const targetStart = "{activeSettingsTab === 'Ceremony' && (";
const targetEnd = "{activeSettingsTab === 'Party' && (";

let startIndex = code.indexOf(targetStart);
let endIndex = code.indexOf(targetEnd);

// I'll manually construct the Ceremony replacement string.
const replacement = `{activeSettingsTab === 'Ceremony' && (
  <div className="space-y-4">
    <DraggableSectionList
      order={settings.ceremonyOrder || ['general', 'ceremony', 'reception', 'extra']}
      onOrderChange={(newOrder) => setSettings({...settings, ceremonyOrder: newOrder})}
      sections={{
        general: {
          id: 'general',
          title: (
            <input 
              className="font-serif text-xl bg-transparent border-0 border-b border-transparent hover:border-slate-200 focus:border-orange-400 outline-none w-full max-w-[350px]" 
              value={settings.ceremonySectionTitle || "Section 1: General Content"} 
              onChange={e => setSettings({...settings, ceremonySectionTitle: e.target.value})} 
            />
          ),
          content: (
            <div className="space-y-4">
               <div className="space-y-1">
                  <label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Title Header</label>
                  <input placeholder="When&Where Title" className="w-full border-b border-slate-100 p-2 bg-transparent" value={settings.whenWhereTitle || ""} onChange={e => setSettings({...settings, whenWhereTitle: e.target.value})} />
               </div>
               <div className="space-y-1">
                  <label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Wedding Date</label>
                  <input type="date" className="w-full border-b border-slate-100 p-2 bg-transparent" value={settings.weddingDate} onChange={e => setSettings({...settings, weddingDate: e.target.value})} />
               </div>
               <ImageUploadInput 
                  label="Hero Image" 
                  value={settings.whenAndWhereImage || ""} 
                  onChange={url => setSettings({...settings, whenAndWhereImage: url})} 
                  mediaLibrary={settings.mediaLibrary}
                  onMediaLibraryUpdate={addToMediaLibrary}
               />
            </div>
          )
        },
        ceremony: {
          id: 'ceremony',
          title: (
            <input 
              className="font-serif text-xl bg-transparent border-0 border-b border-transparent hover:border-slate-200 focus:border-orange-400 outline-none w-full max-w-[350px]" 
              value={settings.ceremonyDetailsSectionTitle || "Section 2: Ceremony Details"} 
              onChange={e => setSettings({...settings, ceremonyDetailsSectionTitle: e.target.value})} 
            />
          ),
          content: (
            <div className="space-y-4">
               <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2"><label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold">Church Name</label><input className="w-full border-b border-slate-200 outline-none pb-1 bg-transparent" value={settings.churchName ?? ''} onChange={e => setSettings({...settings, churchName: e.target.value})} /></div>
                  <div className="space-y-2"><label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold">Church Time</label><input className="w-full border-b border-slate-200 outline-none pb-1 bg-transparent" value={settings.churchTime ?? ''} onChange={e => setSettings({...settings, churchTime: e.target.value})} /></div>
                  <div className="space-y-2 md:col-span-2"><label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold">Church Address</label><input className="w-full border-b border-slate-200 outline-none pb-1 bg-transparent" value={settings.churchAddress ?? ''} onChange={e => setSettings({...settings, churchAddress: e.target.value})} /></div>
               </div>
               <ImageUploadInput 
                  label="Image" 
                  value={settings.churchImage} 
                  onChange={url => setSettings({...settings, churchImage: url})} 
                  mediaLibrary={settings.mediaLibrary}
                  onMediaLibraryUpdate={addToMediaLibrary}
               />
            </div>
          )
        },
        reception: {
          id: 'reception',
          title: (
            <input 
              className="font-serif text-xl bg-transparent border-0 border-b border-transparent hover:border-slate-200 focus:border-orange-400 outline-none w-full max-w-[350px]" 
              value={settings.receptionDetailsSectionTitle || "Section 3: Reception Details"} 
              onChange={e => setSettings({...settings, receptionDetailsSectionTitle: e.target.value})} 
            />
          ),
          content: (
            <div className="space-y-4">
               <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2"><label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold">Venue Name</label><input className="w-full border-b border-slate-200 outline-none pb-1 bg-transparent" value={settings.venueName} onChange={e => setSettings({...settings, venueName: e.target.value})} /></div>
                  <div className="space-y-2"><label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold">Venue Time</label><input className="w-full border-b border-slate-200 outline-none pb-1 bg-transparent" value={settings.venueTime} onChange={e => setSettings({...settings, venueTime: e.target.value})} /></div>
                  <div className="space-y-2 md:col-span-2"><label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold">Venue Address</label><input className="w-full border-b border-slate-200 outline-none pb-1 bg-transparent" value={settings.venueAddress} onChange={e => setSettings({...settings, venueAddress: e.target.value})} /></div>
               </div>
               <ImageUploadInput 
                  label="Image" 
                  value={settings.venueImage} 
                  onChange={url => setSettings({...settings, venueImage: url})} 
                  mediaLibrary={settings.mediaLibrary}
                  onMediaLibraryUpdate={addToMediaLibrary}
               />
            </div>
          )
        },
        extra: {
          id: 'extra',
          title: (
            <input 
              placeholder="Extra Title (e.g. After Party)" 
              className="font-serif text-xl bg-transparent border-0 border-b border-transparent hover:border-slate-200 focus:border-orange-400 outline-none w-full max-w-[350px]" 
              value={settings.ceremonyExtraTitle || ''} 
              onChange={e => setSettings({...settings, ceremonyExtraTitle: e.target.value})} 
            />
          ),
          content: (
            <div className="space-y-4">
               <ImageUploadInput 
                  label="Hero Image" 
                  value={settings.ceremonyExtraImage} 
                  onChange={url => setSettings({...settings, ceremonyExtraImage: url})} 
                  mediaLibrary={settings.mediaLibrary}
                  onMediaLibraryUpdate={addToMediaLibrary}
               />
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
