import fs from 'fs';
import path from 'path';

const dir = 'src/pages';
const files = fs.readdirSync(dir);

for (const file of files) {
  if (file.endsWith('.tsx')) {
    const filePath = path.join(dir, file);
    let code = fs.readFileSync(filePath, 'utf8');
    
    // Remove import
    code = code.replace(/import \{ RenderCustomSections \} from '@\/components\/RenderCustomSections';\n/g, '');
    
    // Remove component invocations
    code = code.replace(/<RenderCustomSections[^>]*\/>/g, '');
    
    // Remove {settings.homeCustomSections && ( ... )} wrapper
    code = code.replace(/\{settings\.\w+CustomSections && \(\s*\)\}/g, '');
    
    fs.writeFileSync(filePath, code);
  }
}
