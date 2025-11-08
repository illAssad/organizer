import { useState, useEffect } from 'react';

interface UseEdgeDetectionOptions {
  edgeSize?: number; // Distance from edge in pixels
  debounceMs?: number; // Debounce time in milliseconds
}

export function useEdgeDetection(options: UseEdgeDetectionOptions = {}) {
  const { edgeSize = 20, debounceMs = 100 } = options;
  const [isNearLeftEdge, setIsNearLeftEdge] = useState(false);

  useEffect(() => {
    let timeoutId: NodeJS.Timeout | null = null;

    const handleMouseMove = (e: MouseEvent) => {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }

      timeoutId = setTimeout(() => {
        const nearEdge = e.clientX <= edgeSize;
        setIsNearLeftEdge(nearEdge);
      }, debounceMs);
    };

    const handleMouseLeave = () => {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
      setIsNearLeftEdge(false);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseleave', handleMouseLeave);

    return () => {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseleave', handleMouseLeave);
    };
  }, [edgeSize, debounceMs]);

  return { isNearLeftEdge };
}
