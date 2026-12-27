import React, { useRef, useEffect, useState } from 'react';
import { AlignLeft, AlignCenter, AlignRight, AlignJustify } from 'lucide-react';

interface WysiwygEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  id?: string;
  className?: string;
  alignment?: string;
  onAlignmentChange?: (alignment: string) => void;
  fontSize?: string;
  onFontSizeChange?: (fontSize: string) => void;
}

export function WysiwygEditor({ 
  value, 
  onChange, 
  placeholder = '', 
  id, 
  className = '',
  alignment,
  onAlignmentChange,
  fontSize,
  onFontSizeChange
}: WysiwygEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const [showLinkModal, setShowLinkModal] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [newTab, setNewTab] = useState(false);

  // Sync value from state only if it is different from HTML representation in editor to protect selection cursor location
  useEffect(() => {
    if (editorRef.current && editorRef.current.innerHTML !== value) {
      editorRef.current.innerHTML = value || '';
    }
  }, [value]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (modalRef.current && !modalRef.current.contains(event.target as Node)) {
        setShowLinkModal(false);
      }
    }
    if (showLinkModal) {
      // Pre-populate if already in a link
      const selection = window.getSelection();
      if (selection && selection.rangeCount > 0) {
        let node = selection.anchorNode;
        if (node?.nodeType === Node.TEXT_NODE) node = node.parentNode;
        if (node instanceof HTMLElement && node.tagName === 'A') {
          setLinkUrl(node.getAttribute('href') || '');
          setNewTab(node.getAttribute('target') === '_blank');
        } else {
          setLinkUrl('');
          setNewTab(false);
        }
      }
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [showLinkModal]);

  const handleInput = () => {
    if (editorRef.current) {
      const html = editorRef.current.innerHTML;
      onChange(html);
    }
  };

  const executeCommand = (command: string, argument: string = '') => {
    document.execCommand(command, false, argument);
    handleInput();
  };

  const handleAddLinkClick = () => {
    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0) {
      savedRangeRef.current = selection.getRangeAt(0);
    }
    setShowLinkModal(true);
  };

  const handleInsertLink = () => {
    if (savedRangeRef.current) {
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(savedRangeRef.current);
    }
    let url = linkUrl.trim();
    if (!url) {
      executeCommand('unlink');
      setShowLinkModal(false);
      return;
    }

    // Basic URL validation/formatting
    if (!/^https?:\/\//i.test(url)) {
      url = 'https://' + url;
    }

    executeCommand('createLink', url);

    // Apply target="_blank" and rel="noopener noreferrer"
    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0) {
      let node = selection.anchorNode;
      if (node?.nodeType === Node.TEXT_NODE) node = node.parentNode;
      
      // If the selection is not an A tag itself, try to find it
      if (node instanceof HTMLElement && node.tagName !== 'A') {
          node = node.querySelector('a') || (node.parentNode as HTMLElement);
      }
      
      if (node instanceof HTMLElement && node.tagName === 'A') {
        if (newTab) {
          node.setAttribute('target', '_blank');
          node.setAttribute('rel', 'noopener noreferrer');
        } else {
          node.removeAttribute('target');
          node.removeAttribute('rel');
        }
      }
    }

    setLinkUrl('');
    setNewTab(false);
    setShowLinkModal(false);
    handleInput();
  };

  const handleRemoveLink = () => {
    if (savedRangeRef.current) {
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(savedRangeRef.current);
    }
    executeCommand('unlink');
    setLinkUrl('');
    setNewTab(false);
    setShowLinkModal(false);
  };

  return (
    <div className={`border border-slate-200 rounded-xl overflow-hidden bg-white shadow-2xs ${className}`}>
      {/* RICH TOOLBAR */}
      <div className="flex flex-wrap items-center gap-1 p-2 bg-slate-55/70 border-b border-slate-105 select-none relative">
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => executeCommand('undo')}
          className="p-1 px-1.5 hover:bg-slate-100 active:bg-slate-200 text-[9px] text-slate-600 font-semibold rounded-lg hover:text-slate-900 transition-colors border border-slate-100 font-sans"
          title="Undo"
        >
          Undo
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => executeCommand('redo')}
          className="p-1 px-1.5 hover:bg-slate-100 active:bg-slate-200 text-[9px] text-slate-600 font-semibold rounded-lg hover:text-slate-900 transition-colors border border-slate-100 font-sans"
          title="Redo"
        >
          Redo
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => executeCommand('bold')}
          className="p-1.5 px-2.5 hover:bg-slate-100 active:bg-slate-200 text-[10px] font-black rounded-lg text-slate-700 hover:text-slate-900 transition-colors border border-slate-100"
          title="Bold text"
        >
          B
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => executeCommand('italic')}
          className="p-1.5 px-2.5 hover:bg-slate-100 active:bg-slate-200 text-[10px] italic font-bold rounded-lg text-slate-700 hover:text-slate-900 transition-colors border border-slate-100"
          title="Italic text"
        >
          I
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => executeCommand('underline')}
          className="p-1.5 px-2.5 hover:bg-slate-100 active:bg-slate-200 text-[10px] underline font-bold rounded-lg text-slate-700 hover:text-slate-900 transition-colors border border-slate-100"
          title="Underline text"
        >
          U
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={handleAddLinkClick}
          className="p-1.5 px-2 hover:bg-slate-100 active:bg-slate-200 text-[10px] font-bold text-orange-500 rounded-lg hover:text-orange-600 transition-colors border border-slate-100 font-mono"
          title="Make hyperlink"
        >
          Link
        </button>

        {onAlignmentChange && (
          <div className="flex bg-white rounded-lg border border-slate-100 p-0.5 shadow-3xs ml-1">
            {(['left', 'center', 'right', 'justify'] as const).map(align => (
              <button
                key={align}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onAlignmentChange(align)}
                className={`p-1 rounded-md transition-all ${
                  (alignment || 'left') === align
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800'
                }`}
              >
                {align === 'left' && <AlignLeft size={11} />}
                {align === 'center' && <AlignCenter size={11} />}
                {align === 'right' && <AlignRight size={11} />}
                {align === 'justify' && <AlignJustify size={11} />}
              </button>
            ))}
          </div>
        )}

        {onFontSizeChange && (
          <select
            value={fontSize || "base"}
            onMouseDown={(e) => e.stopPropagation()}
            onChange={e => onFontSizeChange(e.target.value)}
            className="text-[9px] bg-white border border-slate-100 rounded-lg px-2 py-1 focus:border-slate-800 outline-none font-bold text-slate-600 cursor-pointer shadow-3xs ml-1"
          >
            <option value="base">S</option>
            <option value="lg">M</option>
            <option value="xl">L</option>
            <option value="2xl">XL</option>
          </select>
        )}
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => executeCommand('removeFormat')}
          className="ml-auto p-1.5 px-2.5 hover:bg-red-50 text-[10px] font-bold text-red-500 hover:text-red-600 rounded-lg transition-all border border-transparent hover:border-red-100 font-sans"
          title="Clear formatting"
        >
          Clear
        </button>

        {showLinkModal && (
          <div ref={modalRef} className="absolute top-12 left-0 z-10 bg-white border border-slate-200 p-3 rounded-lg shadow-xl flex flex-col gap-2 w-64">
            <input
              type="text"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="Paste URL..."
              className="text-xs p-2 border border-slate-200 rounded-lg w-full"
            />
            <label className="flex items-center gap-2 text-xs text-slate-600">
              <input
                type="checkbox"
                checked={newTab}
                onChange={(e) => setNewTab(e.target.checked)}
              />
              Open in new tab
            </label>
            <div className="flex items-center justify-between mt-1">
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleRemoveLink}
                className="text-[10px] text-red-500 hover:text-red-600"
              >
                Remove Link
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleInsertLink}
                className="bg-slate-800 text-white text-[10px] px-3 py-1.5 rounded-lg font-bold"
              >
                Apply
              </button>
            </div>
          </div>
        )}
      </div>

      {/* NATIVE WYSIWYG CONTENT AREA */}
      <div
        ref={editorRef}
        id={id}
        contentEditable
        onInput={handleInput}
        className="w-full min-h-[140px] p-4 text-sm text-slate-700 font-sans outline-none focus:ring-0 overflow-y-auto leading-relaxed prose prose-sm focus:outline-none focus:bg-slate-50/20 prose-custom"
        data-placeholder={placeholder}
        style={{ minHeight: '140px' }}
      />
    </div>
  );
}
