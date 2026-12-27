import fs from 'fs';

let content = fs.readFileSync('src/pages/AdminRSVP.tsx', 'utf-8');

// The pattern left behind:
const regex = /<Button onClick=\{\(\) => addCustomSection\('([^']+)'\)\} variant="outline" size="sm" className="text-\[10px\] uppercase tracking-widest font-bold\">\s*\+ Add Section\s*<\/Button>[\s\S]*?\)\)\}\s*<\/div>\s*\)\}\s*<\/div>/g;

content = content.replace(regex, (match, p1) => {
  return `<Button onClick={() => addCustomSection('${p1}')} variant="outline" size="sm" className="text-[10px] uppercase tracking-widest font-bold">+ Add Section</Button>`;
});

fs.writeFileSync('src/pages/AdminRSVP.tsx', content);
