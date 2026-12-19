import { FormRequest, type Rules } from '../lib/core/request/index.js';
import { passwordRules } from './passwordRules.js';

export class RegisterUserRequest extends FormRequest {
  protected prepareForValidation(): void {
    this.merge({
      username: this.string('username').trim().toLowerCase(),
      fullname: this.string('fullname').trim(),
      email: this.string('email').trim().toLowerCase(),
      phone: this.string('phone').trim(),
      password: this.string('password'),
      password_confirmation: this.string('password_confirmation'),
    });
  }

  rules(): Rules {
    return {
      username: [
        'required',
        'string',
        'min:3',
        'max:30',
        `regex:${String.raw`/^[a-z0-9][a-z0-9_]*$/`}`,
        'unique:users',
      ],
      fullname: [
        'required',
        'string',
        `regex:${String.raw`/^\p{L}[\p{L}'.-]*(?:\s+\p{L}[\p{L}'.-]*)+$/u`}`,
      ],
      email: ['required', 'email', 'unique:users'],
      phone: ['required', 'string', `regex:${String.raw`/^\+?[0-9\s-]{7,20}$/`}`],
      password: passwordRules('confirmed'),
    };
  }

  messages() {
    return {
      'username.regex': 'Use 3–30 letters, numbers, or underscores, starting with a letter or number.',
      'fullname.regex': 'Must enter first and last names',
      'phone.regex': 'Enter a valid phone number.',
    };
  }
}
