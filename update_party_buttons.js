import fs from 'fs';
let code = fs.readFileSync('src/pages/AdminRSVP.tsx', 'utf8');
const buttonPattern = /<button onClick=\{\(\) => setSettings\(\{\.\.\.settings, weddingParty: \[\.\.\.\(settings\.weddingParty \|\| \[\]\), \{ id: `member-\$\{Date\.now\(\)\}`, name: '', role: '', description: '', image: '' \}\] \}\)\}[\s\S]*?>\+ Add Member<\/button>/g;
const buttonReplacement = `<Button 
                              onClick={() => setSettings({...settings, weddingParty: [...(settings.weddingParty || []), { id: \`member-\${Date.now()}\`, name: '', role: '', description: '', image: '' }]})}
                              variant="outline" 
                              className="w-full py-8 border-dashed border-2 hover:border-orange-400 hover:text-orange-500 transition-all text-xs uppercase tracking-widest font-bold"
                            >
                              + Add Wedding Party Member
                            </Button>`;
let btnCount = 0;
code = code.replace(buttonPattern, () => {
    btnCount++;
    return buttonReplacement;
});
console.log('Replaced', btnCount, 'buttons');
fs.writeFileSync('src/pages/AdminRSVP.tsx', code);
