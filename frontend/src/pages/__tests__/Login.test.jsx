import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// --- Mocks ---

const mockNavigate = vi.fn();
vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
  Link: ({ to, children, ...props }) => <a href={to} {...props}>{children}</a>,
}));

const mockLogin = vi.fn();
const mockRegister = vi.fn();
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({
    login: mockLogin,
    register: mockRegister,
    loginWithGoogle: vi.fn(),
  }),
}));

const mockToastError = vi.fn();
const mockToastSuccess = vi.fn();
vi.mock('sonner', () => ({
  toast: {
    error: (...args) => mockToastError(...args),
    success: (...args) => mockToastSuccess(...args),
  },
}));

// framer-motion: render children without animation wrapper overhead
vi.mock('framer-motion', () => ({
  motion: {
    div: ({ children, ...props }) => <div {...props}>{children}</div>,
  },
}));

import Login from '../Login';

// --- Helpers ---

function renderLogin() {
  return render(<Login />);
}

function switchToRegister() {
  fireEvent.click(screen.getByTestId('toggle-auth-mode'));
}

async function fillRegisterForm(user, { email = 'test@gmail.com', password = 'Secret123!', name = 'Test User', phone = '9876543210' } = {}) {
  await user.type(screen.getByTestId('register-fullname-input'), name);
  await user.type(screen.getByTestId('register-phone-input'), phone);
  await user.type(screen.getByTestId('login-email-input'), email);
  await user.type(screen.getByTestId('login-password-input'), password);
}

// --- Tests ---

describe('Login page — login mode', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders "Welcome Back" heading in login mode', () => {
    renderLogin();
    expect(screen.getByTestId('login-title')).toHaveTextContent('Welcome Back');
  });

  it('calls login() with trimmed email and password on submit', async () => {
    const user = userEvent.setup();
    mockLogin.mockResolvedValue({ user: { role: 'USER' } });
    renderLogin();

    await user.type(screen.getByTestId('login-email-input'), '  user@gmail.com  ');
    await user.type(screen.getByTestId('login-password-input'), 'password123');
    fireEvent.submit(screen.getByTestId('login-submit-button').closest('form'));

    await waitFor(() => expect(mockLogin).toHaveBeenCalledWith('user@gmail.com', 'password123'));
  });

  it('shows toast error on login failure', async () => {
    const user = userEvent.setup();
    mockLogin.mockRejectedValue({ message: 'Invalid credentials' });
    renderLogin();

    await user.type(screen.getByTestId('login-email-input'), 'bad@gmail.com');
    await user.type(screen.getByTestId('login-password-input'), 'wrongpass');
    fireEvent.submit(screen.getByTestId('login-submit-button').closest('form'));

    await waitFor(() => expect(mockToastError).toHaveBeenCalledWith('Invalid credentials'));
  });
});

describe('Login page — register mode', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders "Create Account" heading after toggling mode', () => {
    renderLogin();
    switchToRegister();
    expect(screen.getByTestId('login-title')).toHaveTextContent('Create Account');
  });

  it('blocks registration without accepting terms', async () => {
    const user = userEvent.setup();
    renderLogin();
    switchToRegister();

    await fillRegisterForm(user);
    // Do NOT check the terms checkbox — submit should be blocked
    fireEvent.submit(screen.getByTestId('login-submit-button').closest('form'));

    await waitFor(() =>
      expect(mockToastError).toHaveBeenCalledWith(
        'You must accept the Terms and Conditions to create an account.'
      )
    );
    expect(mockRegister).not.toHaveBeenCalled();
  });

  it('blocks registration with a non-gmail address', async () => {
    const user = userEvent.setup();
    renderLogin();
    switchToRegister();

    await fillRegisterForm(user, { email: 'user@outlook.com' });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.submit(screen.getByTestId('login-submit-button').closest('form'));

    await waitFor(() =>
      expect(mockToastError).toHaveBeenCalledWith(
        'Only @gmail.com email addresses are permitted for new accounts.'
      )
    );
    expect(mockRegister).not.toHaveBeenCalled();
  });

  it('blocks registration with an invalid phone number', async () => {
    const user = userEvent.setup();
    renderLogin();
    switchToRegister();

    await fillRegisterForm(user, { phone: '1234567890' }); // starts with 1 — invalid
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.submit(screen.getByTestId('login-submit-button').closest('form'));

    await waitFor(() =>
      expect(mockToastError).toHaveBeenCalledWith(
        expect.stringContaining('valid 10-digit phone number')
      )
    );
    expect(mockRegister).not.toHaveBeenCalled();
  });

  it('calls register() with valid form data', async () => {
    const user = userEvent.setup();
    mockRegister.mockResolvedValue({});
    renderLogin();
    switchToRegister();

    await fillRegisterForm(user, { email: 'valid@gmail.com', phone: '9876543210' });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.submit(screen.getByTestId('login-submit-button').closest('form'));

    await waitFor(() =>
      expect(mockRegister).toHaveBeenCalledWith(
        'valid@gmail.com',
        expect.any(String),
        expect.any(String),
        expect.stringContaining('9876543210')
      )
    );
  });
});
