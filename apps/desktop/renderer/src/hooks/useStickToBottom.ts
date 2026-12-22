import { useEffect, useRef, type RefObject } from 'react';

export function useStickToBottom(visibleLength: number): {
  listRef: RefObject<HTMLDivElement | null>;
  handleScroll: () => void;
} {
  const listRef = useRef<HTMLDivElement | null>(null);
  const stickRef = useRef(true);

  useEffect(() => {
    const node = listRef.current;
    if (node !== null && stickRef.current) {
      node.scrollTop = node.scrollHeight;
    }
  }, [visibleLength]);

  const handleScroll = (): void => {
    const node = listRef.current;
    if (node === null) return;
    stickRef.current = node.scrollHeight - node.scrollTop - node.clientHeight < 24;
  };

  return { listRef, handleScroll };
}
