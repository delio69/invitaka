import React from 'react';
import { motion, AnimatePresence } from 'motion/react';

export const FAQSection = ({ items, title, description, alignment = 'center' }: { items: any[], title?: string, description?: string, alignment?: 'left' | 'center' | 'right' }) => {
    const [openIndex, setOpenIndex] = React.useState<number | null>(null);

    const toggleFAQ = (index: number) => {
        setOpenIndex(openIndex === index ? null : index);
    }

    return (
        <section className='w-full flex flex-col items-center justify-center py-8 px-4 bg-[var(--bg-color)]'>
            <div className='w-full max-w-4xl'>
                {(title || description) && (
                    <div className={`mb-10 ${
                        alignment === 'left' ? 'text-left' : alignment === 'right' ? 'text-right' : 'text-center'
                    }`}>
                        {title && <h2 className='text-3xl md:text-5xl font-semibold text-[var(--title-color)] mb-4'>{title}</h2>}
                        {description && <p className={`text-[var(--text-color)] text-xl max-w-lg opacity-100 ${
                            alignment === 'left' ? 'mr-auto' : alignment === 'right' ? 'ml-auto' : 'mx-auto'
                        }`}>{description}</p>}
                    </div>
                )}

                <div className='grid grid-cols-1 gap-y-4'>
                    {items.map((faq, index) => {
                        const isOpen = openIndex === index;
                        return (
                            <div 
                                key={index} 
                                onClick={() => toggleFAQ(index)} 
                                className={`p-4 rounded-xl cursor-pointer transition-all duration-300 border bg-white/20 select-none ${
                                    isOpen 
                                        ? 'border-[var(--accent-color)] shadow-sm' 
                                        : 'border-[var(--text-color)]/20 hover:border-[var(--text-color)]/40'
                                }`}
                            >
                                <div className='flex items-center justify-between gap-4'>
                                    <span className='font-medium text-[var(--title-color)] text-lg'>{faq.question}</span>
                                    <div className={`p-1 rounded transition-colors duration-300 ${isOpen ? 'text-[var(--accent-color)] rotate-180' : 'text-[var(--text-color)]/50'}`}>
                                        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="lucide lucide-chevron-down"><path d="m6 9 6 6 6-6"/></svg>
                                    </div>
                                </div>
                                <AnimatePresence initial={false}>
                                    {isOpen && (
                                        <motion.div
                                            initial={{ height: 0, opacity: 0, marginTop: 0 }}
                                            animate={{ 
                                                height: 'auto', 
                                                opacity: 1, 
                                                marginTop: 12,
                                                transition: {
                                                    height: { duration: 0.25, ease: [0.04, 0.62, 0.23, 0.98] },
                                                    opacity: { duration: 0.2, delay: 0.05 }
                                                }
                                            }}
                                            exit={{ 
                                                height: 0, 
                                                opacity: 0, 
                                                marginTop: 0,
                                                transition: {
                                                    height: { duration: 0.2, ease: [0.04, 0.62, 0.23, 0.98] },
                                                    opacity: { duration: 0.15 }
                                                }
                                            }}
                                            className="overflow-hidden"
                                        >
                                            <p className='text-base text-[var(--text-color)]/90 leading-relaxed text-left pb-1 whitespace-pre-line'>
                                                {faq.answer}
                                            </p>
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                            </div>
                        );
                    })}
                </div>
            </div>
        </section>
    );
};
