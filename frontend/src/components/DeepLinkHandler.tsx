import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { initDeepLinkListener } from '../lib/deepLink';

/** No app nativo, links /vincular abrem o fluxo do aluno automaticamente. */
export function DeepLinkHandler() {
  const navigate = useNavigate();

  useEffect(() => {
    void initDeepLinkListener(() => {
      navigate('/login?tipo=aluno', { replace: true });
    });
  }, [navigate]);

  return null;
}
