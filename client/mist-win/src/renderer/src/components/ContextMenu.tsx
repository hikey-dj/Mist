import { useEffect, useRef } from 'react';

const ContextMenu = ({ items, position, onClose }) => {
    const menuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
        if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
            onClose();
        }
        };

        document.addEventListener('mousedown', handleClickOutside);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, [onClose]);    

    return (
        <div
        ref={menuRef}
        style={{
            position: 'absolute',
            top: position.y,
            left: position.x,
            backgroundColor: 'black',
            border: '1px solid #ccc',
            boxShadow: '0 2px 5px rgba(97, 110, 137, 0.5)',
            zIndex: 1000,
            borderRadius: '4px',
        }}
        onClick={onClose}
        >
        {items.map((item, index) => (
            <div
            key={index}
            style={{
                padding: '8px 12px',
                cursor: 'pointer',
                borderBottom: index < items.length - 1 ? '1px solid #ddd' : 'none',
            }}
            onClick={item.onClick}
            className='hover:bg-slate-300 text-white text-sm'
            >
                {item.label}
            </div>
        ))}
        </div>
    );
};

export default ContextMenu;
