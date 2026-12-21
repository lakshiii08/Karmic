import { Link } from 'react-router-dom';
import { CompassIcon } from 'lucide-react';
import Button from '../components/common/Button';

export default function NotFound() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-ink-50 px-6 text-center">
      <div className="rounded-full bg-karmic-50 text-karmic-600 p-4 mb-4">
        <CompassIcon size={32} />
      </div>
      <h1 className="text-2xl font-semibold text-ink-900 mb-2">Page not found</h1>
      <p className="text-sm text-ink-500 mb-6 max-w-sm">
        The page you're looking for doesn't exist or you may not have access to it.
      </p>
      <Link to="/login">
        <Button>Back to login</Button>
      </Link>
    </div>
  );
}
