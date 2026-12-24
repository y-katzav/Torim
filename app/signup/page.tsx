import { AuthForm } from '@/components/AuthForm';
import { authPageProps } from '@/lib/auth-pages';

export default async function SignupPage({ searchParams }: PageProps<'/signup'>) {
  const props = await authPageProps(searchParams);
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-4 py-10">
      <AuthForm mode="signup" {...props} />
    </main>
  );
}
