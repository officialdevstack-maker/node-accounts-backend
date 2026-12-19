import Auth from "../lib/auth/index.js"
import { sendVerificationCode } from "../lib/auth/verification.js"
import { getSettings } from "../lib/admin/settings.js"
import { Controller } from "../lib/core/controller/index.js"
import { User } from "../models/User.js"
import { assignDefaultRoles } from "../lib/rbac/manage.js"
import type { RegisterUserRequest } from "../requests/RegisterUserRequest.js"

class RegisterUserController extends Controller {
    async create(req: RegisterUserRequest) {
        const settings = await getSettings()
        this.abortIf(settings.registration_enabled !== true, 403, 'Registration is currently closed.')
        const data = req.validated<{ username: string; fullname: string; email: string; phone: string; password: string }>()

        const created = await User.create({
            username: data.username,
            fullname: data.fullname,
            email: data.email,
            phone: data.phone,
            password: data.password,
        })
        if (!settings.email_verification_required) {
            created.isVerified = true
            await created.save()
        }
        await created.refresh()
        try {
            await assignDefaultRoles(created.id)
        } catch (error) {
            console.error('[register] could not assign default roles', error)
        }

        const user = await Auth.login(created)
        if (!user) throw new Error('Registered user could not be loaded after sign-in.')

        const token = Auth.token()
        if (!token) throw new Error('Authentication token was not issued after registration.')

        let codeSent = false
        if (settings.email_verification_required) {
            try {
                codeSent = (await sendVerificationCode(user)).sent
            } catch (error) {
                console.error('[register] could not send verification code', error)
            }
        }

        return this.created(
            {
                auth: user,
                token,
                user,
                verification: { required: settings.email_verification_required, sent: codeSent },
            },
            'successfully registered'
        )
    }
}

export const registerUserController = new RegisterUserController()
