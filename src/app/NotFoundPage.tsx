import { useNavigate } from 'react-router';
import { Button, Card } from '../ui';

export function NotFoundPage() {
  const navigate = useNavigate();
  return (
    <Card>
      <div className="not-found">
        <span className="display-xl not-found-code">404</span>
        <div className="not-found-text">
          <h1 className="lore not-found-title">Essa página se perdeu na névoa.</h1>
          <div>
            <Button variant="secondary" icon="home" onClick={() => navigate('/')}>
              Voltar ao início
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}
