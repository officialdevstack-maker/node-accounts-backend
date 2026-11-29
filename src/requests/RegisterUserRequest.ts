import { FormRequest, type Rules } from '../lib/core/request/index.js';
import { passwordRules } from './passwordRules.js';

export class RegisterUserRequest extends FormRequest {
  protected prepareForValidation(): void {
    this.merge({
      fullname: this.string('fullname').trim(),
      email: this.string('email').trim().toLowerCase(),
      phone: this.string('phone').trim(),
      password: this.string('password'),
      password_confirmation: this.string('password_confirmation'),
    });
  }

  rules(): Rules {
    return {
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
      'fullname.regex': 'Must enter first and last names',
      'phone.regex': 'Enter a valid phone number.',
    };
  }
}
