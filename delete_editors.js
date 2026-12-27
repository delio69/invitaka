import fs from 'fs';
let code = fs.readFileSync('src/pages/AdminRSVP.tsx', 'utf8');
code = code.replace(/<SectionListEditor[\s\S]*?\/>/g, '');
fs.writeFileSync('src/pages/AdminRSVP.tsx', code);
