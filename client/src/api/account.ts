import { useMutation } from '@tanstack/react-query';
import {
  register,
  signIn,
} from './legacy';

export function useSignIn() {
  return useMutation({
    mutationFn: ({ email, password }: { email: string; password: string }) =>
      signIn(email, password),
  });
}

export function useRegister() {
  return useMutation({
    mutationFn: (input: { displayName: string; email: string; password: string }) =>
      register(input.displayName, input.email, input.password),
  });
}
