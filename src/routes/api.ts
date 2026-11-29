import "../middleware/kernel.js";
import express from "express";
import { Route } from "../lib/core/routing/index.js";
import { authenticationController } from "../controllers/AuthenticationController.js";
import { adminActivityController } from "../controllers/AdminActivityController.js";
import { adminStatsController } from "../controllers/AdminStatsController.js";
import { adminSettingController } from "../controllers/AdminSettingController.js";
import { adminUserController } from "../controllers/AdminUserController.js";
import { adminRoleController } from "../controllers/AdminRoleController.js";
import { internalPayMerchantClientController } from "../controllers/InternalPayMerchantClientController.js";
import { internalOidcClientController } from "../controllers/InternalOidcClientController.js";
import { activityController } from "../controllers/ActivityController.js";
import { avatarController } from "../controllers/AvatarController.js";
import { changePasswordController } from "../controllers/ChangePasswordController.js";
import { connectedAppController } from "../controllers/ConnectedAppController.js";
import { deviceController } from "../controllers/DeviceController.js";
import { forgotPasswordController } from "../controllers/ForgotPasswordController.js";
import { internalUserController } from "../controllers/InternalUserController.js";
import { kycController } from "../controllers/KycController.js";
import { oidcController } from "../controllers/OidcController.js";
import { preferenceController } from "../controllers/PreferenceController.js";
import { privacyController } from "../controllers/PrivacyController.js";
import { registerUserController } from "../controllers/RegisterUserController.js";
import { resetPasswordController } from "../controllers/ResetPasswordController.js";
import { verifyRegisteredUserController } from "../controllers/VerifyRegisteredUserController.js";
import { ChangePasswordRequest } from "../requests/ChangePasswordRequest.js";
import { DeleteAccountRequest } from "../requests/DeleteAccountRequest.js";
import { ForgotPasswordRequest } from "../requests/ForgotPasswordRequest.js";
import { RegisterUserRequest } from "../requests/RegisterUserRequest.js";
import { ResetPasswordRequest } from "../requests/ResetPasswordRequest.js";
import { UpdateProfileRequest } from "../requests/UpdateProfileRequest.js";
import { AdminCreateUserRequest } from "../requests/AdminCreateUserRequest.js";

Route.group({ prefix: "/auth", as: "auth." }, () => {
  Route.post("/login", [authenticationController, "create"]).middleware("throttle:auth").name("login");
  Route.post("/forgot-password", [forgotPasswordController, "create"]).request(ForgotPasswordRequest).middleware("throttle:auth").name("forgot-password");
  Route.post("/reset-password", [resetPasswordController, "create"]).request(ResetPasswordRequest).middleware("throttle:auth").name("reset-password");
  Route.get("/avatars/{file}", [avatarController, "show"]).name("avatars.show");

  Route.middleware("auth").group(() => {
    Route.get("/preferences", [preferenceController, "show"]).name("preferences.show");
    Route.patch("/preferences", [preferenceController, "update"]).name("preferences.update");
    Route.post("/logout", [authenticationController, "delete"]).name("logout");
    Route.get("/devices", [deviceController, "index"]).name("devices.index");
    Route.post("/devices/logout-others", [deviceController, "destroyOthers"]).name("devices.logout-others");
    Route.delete("/devices/{id}", [deviceController, "destroy"]).whereNumber("id").name("devices.destroy");
    Route.get("/connected-apps", [connectedAppController, "index"]).name("connected-apps.index");
    Route.delete("/connected-apps/{id}", [connectedAppController, "destroy"]).whereNumber("id").name("connected-apps.destroy");
    Route.get("/activity", [activityController, "index"]).name("activity.index");
    Route.get("/profile", [authenticationController, "show"]).name("profile");
    Route.get("/kyc", [kycController, "show"]).name("kyc.show");
    Route.post("/kyc", [kycController, "store"]).middleware("throttle:5,1").name("kyc.store");
    Route.put("/kyc/documents/{kind}", [kycController, "upload"])
      .middleware(express.raw({ type: ["image/png", "image/jpeg", "application/pdf"], limit: "5mb" }), "throttle:10,1")
      .name("kyc.upload");
    Route.put("/avatar", [avatarController, "update"])
      .middleware(express.raw({ type: ["image/png", "image/jpeg", "image/webp"], limit: "1mb" }), "throttle:10,1")
      .name("avatar.update");
    Route.delete("/avatar", [avatarController, "destroy"]).name("avatar.destroy");
    Route.patch("/profile", [authenticationController, "update"]).request(UpdateProfileRequest).middleware("throttle:10,1").name("profile.update");
    Route.post("/verify-email", [verifyRegisteredUserController, "create"]).middleware("throttle:5,1").name("verify-email.send");
    Route.post("/resend-verification", [verifyRegisteredUserController, "create"]).middleware("throttle:5,1").name("verify-email.resend");
    Route.post("/verify-email/confirm", [verifyRegisteredUserController, "store"]).middleware("throttle:10,1").name("verify-email.confirm");
    Route.post("/change-password", [changePasswordController, "update"]).request(ChangePasswordRequest).middleware("throttle:auth").name("change-password");
    Route.get("/privacy/export", [privacyController, "export"]).middleware("throttle:5,1").name("privacy.export");
    Route.post("/delete-account", [privacyController, "destroy"]).request(DeleteAccountRequest).middleware("throttle:5,1").name("account.destroy");
  });

  Route.post("/register", [registerUserController, "create"]).request(RegisterUserRequest).middleware("throttle:auth").name("register");
});

Route.group({ prefix: "/oidc", as: "oidc." }, () => {
  Route.get("/.well-known/openid-configuration", [oidcController, "discovery"]).name("discovery");
  Route.get("/jwks", [oidcController, "jwks"]).name("jwks");
  Route.get("/client-info", [oidcController, "clientInfo"]).middleware("throttle:60,1").name("client-info");
  Route.get("/authorize", [oidcController, "authorize"]).middleware("throttle:60,1").name("authorize");
  Route.post("/token", [oidcController, "token"]).middleware("throttle:60,1").name("token");
  Route.post("/introspect", [oidcController, "introspect"]).name("introspect");
  Route.match(["get", "post"], "/userinfo", [oidcController, "userinfo"]).middleware("throttle:60,1").name("userinfo");
  Route.post("/revoke", [oidcController, "revoke"]).middleware("throttle:60,1").name("revoke");
  Route.get("/logout", [oidcController, "logout"]).middleware("throttle:60,1").name("logout");

  Route.middleware("auth").group(() => {
    Route.get("/consent", [oidcController, "consentShow"]).name("consent.show");
    Route.post("/consent", [oidcController, "consentStore"]).name("consent.store");
  });
});

Route.group({ prefix: "/internal", as: "internal." }, () => {
  Route.get("/users/{id}", [internalUserController, "show"])
    .middleware("internal", "service:users:read")
    .whereNumber("id")
    .name("users.show");

  Route.get("/users/{id}/bvn", [internalUserController, "bvn"])
    .middleware("internal-key", "throttle:120,1")
    .whereNumber("id")
    .name("users.bvn");

  Route.middleware("internal-key", "throttle:120,1").group(() => {
    Route.get("/admin/oidc-clients", [internalOidcClientController, "index"])
      .name("admin.oidc-clients.index");
    Route.post("/admin/oidc-clients", [internalOidcClientController, "store"])
      .name("admin.oidc-clients.store");
    Route.get("/admin/oidc-clients/{clientId}", [internalOidcClientController, "show"])
      .name("admin.oidc-clients.show");
    Route.patch("/admin/oidc-clients/{clientId}", [internalOidcClientController, "update"])
      .name("admin.oidc-clients.update");
    Route.delete("/admin/oidc-clients/{clientId}", [internalOidcClientController, "destroy"])
      .name("admin.oidc-clients.destroy");
    Route.get("/stats/users", [adminStatsController, "summary"]).name("stats.users");
    Route.get("/stats/active-users-chart", [adminStatsController, "activeChart"]).name("stats.chart");

    Route.post("/admin/pay-merchants/{merchantId}/oauth-client", [internalPayMerchantClientController, "store"])
      .name("admin.pay-merchants.oauth-client.store");
    Route.get("/admin/pay-merchants/{merchantId}/oauth-client", [internalPayMerchantClientController, "show"])
      .name("admin.pay-merchants.oauth-client.show");
    Route.post("/admin/pay-merchants/{merchantId}/oauth-client/rotate", [internalPayMerchantClientController, "rotate"])
      .name("admin.pay-merchants.oauth-client.rotate");
    Route.post("/admin/pay-merchants/{merchantId}/oauth-client/revoke", [internalPayMerchantClientController, "revoke"])
      .name("admin.pay-merchants.oauth-client.revoke");

    Route.get("/admin/users", [adminUserController, "index"]).name("admin.users.index");
    Route.post("/admin/users", [adminUserController, "store"]).request(AdminCreateUserRequest).name("admin.users.store");
    Route.get("/admin/users/{id}", [adminUserController, "show"]).whereNumber("id").name("admin.users.show");
    Route.post("/admin/users/{id}/kyc", [adminUserController, "reviewKyc"]).whereNumber("id").name("admin.users.kyc");
    Route.get("/admin/users/{id}/kyc/documents/{kind}", [adminUserController, "kycDocument"])
      .whereNumber("id").name("admin.users.kyc.document");
    Route.post("/admin/users/{id}/suspend", [adminUserController, "suspend"]).whereNumber("id").name("admin.users.suspend");
    Route.post("/admin/users/{id}/unsuspend", [adminUserController, "unsuspend"]).whereNumber("id").name("admin.users.unsuspend");
    Route.post("/admin/users/{id}/revoke-sessions", [adminUserController, "revokeSessions"]).whereNumber("id").name("admin.users.revoke-sessions");
    Route.post("/admin/users/{id}/verify-email", [adminUserController, "verifyEmail"]).whereNumber("id").name("admin.users.verify-email");
    Route.get("/admin/activity", [adminActivityController, "index"]).name("admin.activity.index");
    Route.get("/admin/roles", [adminRoleController, "index"]).name("admin.roles.index");
    Route.post("/admin/roles", [adminRoleController, "store"]).name("admin.roles.store");
    Route.put("/admin/roles/{id}", [adminRoleController, "update"]).whereNumber("id").name("admin.roles.update");
    Route.delete("/admin/roles/{id}", [adminRoleController, "destroy"]).whereNumber("id").name("admin.roles.destroy");
    Route.get("/admin/permissions", [adminRoleController, "permissions"]).name("admin.permissions.index");
    Route.put("/admin/users/{id}/roles", [adminRoleController, "assignRoles"]).whereNumber("id").name("admin.users.roles");
    Route.get("/admin/settings", [adminSettingController, "index"]).name("admin.settings.index");
    Route.post("/admin/settings", [adminSettingController, "update"]).name("admin.settings.update");
  });
});

export const apiV1Route = Route.router();