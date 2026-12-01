import { useLocation, useNavigate } from 'react-router-dom';
import type { RestudyState } from '../study/StudyPage.tsx';

/** Opens a study session for exactly these cards; "End session" comes back to the current page. */
export function useRestudy(): (cardIds: string[], title: string) => void {
  const navigate = useNavigate();
  const location = useLocation();
  return (cardIds, title) => {
    const state: RestudyState = {
      cardIds,
      title,
      returnTo: `${location.pathname}${location.search}`,
    };
    navigate('/study/cards', { state });
  };
}
