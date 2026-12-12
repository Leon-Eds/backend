import { resolveFrontendUrl } from "./frontend-url";

/**
 * Utility to wrap body content in a premium, responsive HTML shell.
 */
function wrapInShell(title: string, headerTitle: string, bodyHtml: string): string {
  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>${title}</title>
      <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Outfit:wght@500;600;700&display=swap" rel="stylesheet">
      <style>
        body {
          font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
          background-color: #f3f4f6;
          color: #374151;
          margin: 0;
          padding: 0;
          -webkit-font-smoothing: antialiased;
        }
        .outer-container {
          width: 100%;
          background-color: #f3f4f6;
          padding: 40px 0;
        }
        .container {
          max-width: 600px;
          margin: 0 auto;
          background: #ffffff;
          border-radius: 16px;
          box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.05), 0 4px 6px -2px rgba(0, 0, 0, 0.05);
          overflow: hidden;
          border: 1px solid #e5e7eb;
          padding: 24px;
        }
        .header {
          background: linear-gradient(135deg, #013a25 0%, #004b30 100%);
          padding: 42px 24px;
          text-align: center;
          border-radius: 12px;
        }
        .header h1 {
          color: #ffffff;
          font-family: 'Outfit', sans-serif;
          font-size: 26px;
          font-weight: 700;
          margin: 0;
          letter-spacing: -0.02em;
        }
        .header p {
          color: #34d399;
          font-size: 14px;
          margin: 8px 0 0;
          font-weight: 600;
          letter-spacing: 0.05em;
          text-transform: uppercase;
        }
        .content {
          padding: 32px 8px 16px;
          line-height: 1.6;
        }
        .content h2 {
          color: #004b30;
          font-family: 'Outfit', sans-serif;
          font-size: 22px;
          font-weight: 700;
          margin: 0 0 16px;
        }
        .content p {
          margin: 0 0 16px;
          font-size: 15px;
          color: #4b5563;
        }
        .content strong {
          color: #111827;
        }
        .alert-box {
          background-color: #ecfdf5;
          border-left: 4px solid #004b30;
          border-radius: 4px;
          padding: 16px;
          margin: 24px 0;
          color: #013a25;
          font-weight: 500;
          font-size: 15px;
        }
        .alert-box-warning {
          background-color: #fffbeb;
          border-left: 4px solid #d97706;
          border-radius: 4px;
          padding: 16px;
          margin: 24px 0;
          color: #78350f;
          font-weight: 500;
          font-size: 15px;
        }
        .alert-box-danger {
          background-color: #fef2f2;
          border-left: 4px solid #b91c1c;
          border-radius: 4px;
          padding: 16px;
          margin: 24px 0;
          color: #b91c1c;
          font-weight: 500;
          font-size: 15px;
        }
        .card {
          background-color: #f9fafb;
          border-radius: 10px;
          padding: 20px;
          margin: 24px 0;
          border: 1px solid #f3f4f6;
        }
        .card table {
          width: 100%;
          border-collapse: collapse;
        }
        .card td {
          padding: 10px 0;
          font-size: 15px;
          vertical-align: top;
          border-bottom: 1px solid #f3f4f6;
        }
        .card tr:last-child td {
          border-bottom: none;
        }
        .card td.label {
          font-weight: 600;
          color: #6b7280;
          width: 150px;
        }
        .card td.value {
          color: #111827;
          font-weight: 500;
        }
        .btn {
          display: inline-block;
          background-color: #004b30;
          color: #ffffff !important;
          text-decoration: none;
          padding: 14px 32px;
          font-weight: 600;
          border-radius: 8px;
          margin: 24px 0;
          text-align: center;
          font-size: 15px;
          box-shadow: 0 4px 6px -1px rgba(0, 75, 48, 0.25);
        }
        .btn:hover {
          background-color: #013a25;
        }
        .btn-orange {
          display: inline-block;
          background-color: #b45309;
          color: #ffffff !important;
          text-decoration: none;
          padding: 14px 32px;
          font-weight: 600;
          border-radius: 8px;
          margin: 24px 0;
          text-align: center;
          font-size: 15px;
          box-shadow: 0 4px 6px -1px rgba(180, 83, 9, 0.25);
        }
        .btn-orange:hover {
          background-color: #78350f;
        }
        .footer {
          text-align: center;
          padding: 24px 8px 8px;
          font-size: 13px;
          color: #9ca3af;
          border-top: 1px solid #f3f4f6;
          margin-top: 32px;
        }
        .footer a {
          color: #004b30;
          text-decoration: none;
          font-weight: 600;
        }
      </style>
    </head>
    <body>
      <div class="outer-container">
        <div class="container">
          <div class="header">
            <h1>${headerTitle}</h1>
            <p>LeonEd Africa</p>
          </div>
          <div class="content">
            ${bodyHtml}
          </div>
          <div class="footer">
            <p>This is an automated message from LeonEd Africa.</p>
            <p>&copy; ${new Date().getFullYear()} <a href="https://leoned.app">LeonEd Africa</a>. All rights reserved.</p>
          </div>
        </div>
      </div>
    </body>
    </html>
  `;
}

// LeonEd schools operate in West Africa Time
const ATTENDANCE_TIME_ZONE = "Africa/Lagos";

function escapeHtml(value: string): string {
  return value.replace(/[&<>'"]/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "'": "&#39;",
    '"': "&quot;",
  })[character]!);
}

export const emailTemplates = {
  /**
   * 1. School Registration Welcome Email
   */
  getSchoolWelcome(adminName: string, schoolName: string, slug: string): { subject: string; html: string } {
    // The school's own login page, branded with its crest and colours
    const schoolLink = `${resolveFrontendUrl().replace(/\/+$/, "")}/s/${encodeURIComponent(slug)}`;
    const subject = `Welcome to LeonEd Africa, ${schoolName}!`;
    const html = wrapInShell(
      subject,
      `Welcome to LeonEd Africa! 🎓`,
      `
      <h2>School Registration Successful</h2>
      <p>Hello <strong>${adminName}</strong>,</p>
      <p>Congratulations! Your school is now registered on LeonEd Africa. We are excited to support your academic management journey.</p>
      
      <div class="alert-box">
        ✓ Your school's own login page is ready. Share it with your staff, students and parents.
      </div>

      <div class="card">
        <table>
          <tr>
            <td class="label">School Name:</td>
            <td class="value">${schoolName}</td>
          </tr>
          <tr>
            <td class="label">Portal Link:</td>
            <td class="value"><a href="${schoolLink}" style="color: #004b30; font-weight: 600; text-decoration: none;">${schoolLink.replace(/^https?:\/\//, "")}</a></td>
          </tr>
        </table>
      </div>

      <p>To get started, log in to your admin dashboard to set up your academic sessions, register classes and subjects, and invite your teachers.</p>
      
      <div style="text-align: center;">
        <a href="${schoolLink}" class="btn" target="_blank">Access Your Dashboard</a>
      </div>
      
      <p>If you need any assistance setting up your portal, feel free to reply to this email.</p>
      `
    );
    return { subject, html };
  },

  /**
   * 2. Password Reset Request Email
   */
  getPasswordReset(name: string, resetToken: string, frontendUrl: string): { subject: string; html: string } {
    const subject = "Reset Your LeonEd Africa Password";
    const resetUrl = `${frontendUrl.replace(/\/+$/, "")}/reset-password?token=${encodeURIComponent(resetToken)}`;
    const html = wrapInShell(
      subject,
      `Password Reset Request 🔑`,
      `
      <h2>Reset Your Password</h2>
      <p>Hello <strong>${name}</strong>,</p>
      <p>We received a request to reset the password associated with your LeonEd Africa account.</p>
      
      <div class="alert-box-warning">
        ⚠ This password reset link will expire in <strong>15 minutes</strong>.
      </div>

      <div style="text-align: center;">
        <a href="${resetUrl}" class="btn-orange" target="_blank">Reset Password</a>
      </div>

      <p>If the button doesn't work, copy and paste the URL below into your browser:</p>
      <p style="word-break: break-all; font-size: 13px; color: #6b7280; background: #f9fafb; padding: 12px; border-radius: 6px; border: 1px solid #f3f4f6;">${resetUrl}</p>
      
      <p>If you did not request this change, you can safely ignore this email; your password will remain secure.</p>
      `
    );
    return { subject, html };
  },

  /**
   * 3. Teacher Welcome/Credentials Email
   */
  getTeacherWelcome(name: string, schoolName: string, systemEmail: string, passwordTemp: string): { subject: string; html: string } {
    const subject = `Welcome to LeonEd Africa — Invitation from ${schoolName}`;
    const loginUrl = `${resolveFrontendUrl()}/login`;
    const html = wrapInShell(
      subject,
      `Welcome to the Faculty!`,
      `
      <h2>Account Credentials Created</h2>
      <p>Hello <strong>${name}</strong>,</p>
      <p>You have been added as a faculty member at <strong>${schoolName}</strong> on the LeonEd Africa portal.</p>

      <div class="alert-box">
        ✓ Your teacher portal profile is set up. Use the credentials below to log in:
      </div>

      <div class="card">
        <table>
          <tr>
            <td class="label">School:</td>
            <td class="value">${schoolName}</td>
          </tr>
          <tr>
            <td class="label">Login Email:</td>
            <td class="value" style="font-family: monospace; font-size: 15px;"><strong>${systemEmail}</strong></td>
          </tr>
          <tr>
            <td class="label">Password:</td>
            <td class="value" style="font-family: monospace; font-size: 15px; color: #b45309;">${passwordTemp}</td>
          </tr>
        </table>
      </div>

      <p>For security reasons, we strongly recommend changing this temporary password immediately after your first login.</p>
      
      <div style="text-align: center;">
        <a href="${loginUrl}" class="btn" target="_blank">Log In to Portal</a>
      </div>
      `
    );
    return { subject, html };
  },

  /**
   * 3b. Bursar Welcome/Credentials Email
   */
  getAttendanceOfficerWelcome(name: string, schoolName: string, systemEmail: string, passwordTemp: string): { subject: string; html: string } {
    const subject = `Welcome to LeonEd Africa — Invitation from ${schoolName}`;
    const loginUrl = `${resolveFrontendUrl()}/login`;
    const html = wrapInShell(
      subject,
      `Welcome to the Attendance Team!`,
      `
      <h2>Attendance Officer Account Created</h2>
      <p>Hello <strong>${name}</strong>,</p>
      <p>You have been added as an Attendance Officer at <strong>${schoolName}</strong> on the LeonEd Africa portal. You can scan any student's ID card to record their attendance.</p>

      <div class="card">
        <table>
          <tr>
            <td class="label">School:</td>
            <td class="value">${schoolName}</td>
          </tr>
          <tr>
            <td class="label">Login Email:</td>
            <td class="value" style="font-family: monospace; font-size: 15px;"><strong>${systemEmail}</strong></td>
          </tr>
          <tr>
            <td class="label">Password:</td>
            <td class="value" style="font-family: monospace; font-size: 15px; color: #b45309;">${passwordTemp}</td>
          </tr>
        </table>
      </div>

      <p>For security reasons, we strongly recommend changing this temporary password immediately after your first login.</p>

      <div style="text-align: center;">
        <a href="${loginUrl}" class="btn" target="_blank">Log In to Portal</a>
      </div>
      `
    );
    return { subject, html };
  },

  getBursarWelcome(name: string, schoolName: string, systemEmail: string, passwordTemp: string): { subject: string; html: string } {
    const subject = `Welcome to LeonEd Africa — Invitation from ${schoolName}`;
    const html = wrapInShell(
      subject,
      `Welcome to the Finance Team! 💼`,
      `
      <h2>Bursar Account Credentials Created</h2>
      <p>Hello <strong>${name}</strong>,</p>
      <p>You have been added as a Bursar at <strong>${schoolName}</strong> on the LeonEd Africa portal.</p>

      <div class="alert-box">
        ✓ Your bursar portal profile is set up. Use the credentials below to log in:
      </div>

      <div class="card">
        <table>
          <tr>
            <td class="label">School:</td>
            <td class="value">${schoolName}</td>
          </tr>
          <tr>
            <td class="label">Login Email:</td>
            <td class="value" style="font-family: monospace; font-size: 15px;"><strong>${systemEmail}</strong></td>
          </tr>
          <tr>
            <td class="label">Password:</td>
            <td class="value" style="font-family: monospace; font-size: 15px; color: #b45309;">${passwordTemp}</td>
          </tr>
        </table>
      </div>

      <p>For security reasons, we strongly recommend changing this temporary password immediately after your first login.</p>
      
      <div style="text-align: center;">
        <a href="https://leoned.app/login" class="btn" target="_blank">Log In to Portal</a>
      </div>
      `
    );
    return { subject, html };
  },

  /**
   * 4. Student/Parent Onboarding Email
   */
  getStudentWelcome(
    parentEmail: string,
    parentName: string,
    studentName: string,
    schoolName: string,
    systemEmail: string,
    admissionNumber: string,
    passwordTemp: string
  ): { subject: string; html: string } {
    const subject = `Student Account Onboarding — ${schoolName}`;
    const loginUrl = `${resolveFrontendUrl()}/login`;
    const html = wrapInShell(
      subject,
      `Welcome to the Portal! 📝`,
      `
      <h2>Student Portal Access Details</h2>
      <p>Dear <strong>${parentName || "Parent/Guardian"}</strong>,</p>
      <p>We are pleased to inform you that <strong>${studentName}</strong> is registered at <strong>${schoolName}</strong> on the LeonEd Africa portal.</p>

      <div class="alert-box">
        ✓ You can now monitor grades, check report cards, and track attendance using the portal details below:
      </div>

      <div class="card">
        <table>
          <tr>
            <td class="label">Student Name:</td>
            <td class="value">${studentName}</td>
          </tr>
          <tr>
            <td class="label">Admission No:</td>
            <td class="value" style="font-family: monospace;"><strong>${admissionNumber}</strong></td>
          </tr>
          <tr>
            <td class="label">Login Email/ID:</td>
            <td class="value" style="font-family: monospace;"><strong>${systemEmail}</strong></td>
          </tr>
          <tr>
            <td class="label">Password:</td>
            <td class="value" style="font-family: monospace; color: #b45309;">${passwordTemp}</td>
          </tr>
        </table>
      </div>

      <p>Please click the link below to access the login dashboard:</p>
      
      <div style="text-align: center;">
        <a href="${loginUrl}" class="btn" target="_blank">Access Student Portal</a>
      </div>
      `
    );
    return { subject, html };
  },

  /**
   * 5. Class Created Notification Email
   */
  getClassCreated(schoolName: string, className: string, arm: string): { subject: string; html: string } {
    const subject = `New Class Added: ${className} ${arm}`.trim();
    const html = wrapInShell(
      subject,
      `New Class Configured 🏫`,
      `
      <h2>Class Setup Completed</h2>
      <p>Hello Admin,</p>
      <p>A new class has been created successfully in the <strong>${schoolName}</strong> portal registry.</p>
      
      <div class="alert-box">
        ✓ Class ${className} ${arm || ""} is now active and ready for enrollment.
      </div>

      <div class="card">
        <table>
          <tr>
            <td class="label">Class Name:</td>
            <td class="value">${className}</td>
          </tr>
          <tr>
            <td class="label">Class Arm/Section:</td>
            <td class="value">${arm || "None"}</td>
          </tr>
          <tr>
            <td class="label">Created At:</td>
            <td class="value">${new Date().toLocaleString()}</td>
          </tr>
        </table>
      </div>

      <p>You can now navigate to your dashboard to assign teachers, attach subjects, or register students to this class.</p>
      `
    );
    return { subject, html };
  },

  /**
   * 6. Session Created Notification Email
   */
  getSessionCreated(schoolName: string, sessionName: string, startDate: Date, endDate: Date): { subject: string; html: string } {
    const subject = `New Academic Session Created: ${sessionName}`;
    const html = wrapInShell(
      subject,
      `New Academic Session 📅`,
      `
      <h2>Session Setup Completed</h2>
      <p>Hello Admin,</p>
      <p>A new academic session has been created successfully in the <strong>${schoolName}</strong> portal registry.</p>
      
      <div class="alert-box">
        ✓ Session <strong>${sessionName}</strong> is now configured.
      </div>

      <div class="card">
        <table>
          <tr>
            <td class="label">Session Name:</td>
            <td class="value"><strong>${sessionName}</strong></td>
          </tr>
          <tr>
            <td class="label">Start Date:</td>
            <td class="value">${new Date(startDate).toLocaleDateString()}</td>
          </tr>
          <tr>
            <td class="label">End Date:</td>
            <td class="value">${new Date(endDate).toLocaleDateString()}</td>
          </tr>
        </table>
      </div>

      <p>You can mark this session as active within your school configuration panel to direct grading and registration to this term.</p>
      `
    );
    return { subject, html };
  },

  /**
   * 7. Super Admin Welcome Email
   */
  getSuperAdminWelcome(name: string, email: string): { subject: string; html: string } {
    const subject = "LeonEd Africa — Super Admin Account Created";
    const html = wrapInShell(
      subject,
      `System Authorized 🛡️`,
      `
      <h2>Super Admin Configured</h2>
      <p>Hello <strong>${name}</strong>,</p>
      <p>Your Super Admin security profile has been successfully initialized on LeonEd Africa.</p>

      <div class="alert-box">
        ✓ You have full administrative privileges to monitor platform metrics, manage registered schools, and edit billing.
      </div>

      <div class="card">
        <table>
          <tr>
            <td class="label">Role:</td>
            <td class="value"><strong>Super Admin</strong></td>
          </tr>
          <tr>
            <td class="label">Login Email:</td>
            <td class="value" style="font-family: monospace;"><strong>${email}</strong></td>
          </tr>
        </table>
      </div>

      <div style="text-align: center;">
        <a href="https://leoned.app/login" class="btn" target="_blank">Access Admin Console</a>
      </div>
      
      <p>Please ensure your account credentials are kept secure at all times.</p>
      `
    );
    return { subject, html };
  },

  /**
   * 8. OTP Verification Email
   */
  getVerificationOtp(name: string, otp: string): { subject: string; html: string } {
    const subject = "LeonEd Africa — Email Verification OTP";
    const html = wrapInShell(
      subject,
      `Verify Your Email ✉️`,
      `
      <h2>One-Time Verification Code</h2>
      <p>Hello <strong>${name}</strong>,</p>
      <p>Thank you for signing up with LeonEd Africa. To complete your registration and verify your email address, please use the following One-Time Password (OTP):</p>
      
      <div style="text-align: center; margin: 36px 0;">
        <div style="display: inline-block; font-family: monospace; font-size: 34px; font-weight: 700; letter-spacing: 8px; color: #004b30; background: #ecfdf5; padding: 14px 42px; border-radius: 10px; border: 2px dashed #34d399; box-shadow: 0 4px 6px -1px rgba(0, 75, 48, 0.05);">
          ${otp}
        </div>
      </div>

      <div class="alert-box-warning" style="text-align: center;">
        ⚠ This verification code is active for <strong>15 minutes</strong>. Do not share it with others.
      </div>
      
      <p>If you did not initiate this registration request, please disregard this automated notification.</p>
      `
    );
    return { subject, html };
  },

  /**
   * Public landing-page contact enquiry.
   */
  getContactQuery(query: {
    name: string;
    email: string;
    phone?: string;
    schoolName: string;
    message?: string;
  }): { subject: string; html: string } {
    const name = escapeHtml(query.name);
    const email = escapeHtml(query.email);
    const phone = query.phone ? escapeHtml(query.phone) : "Not provided";
    const schoolName = escapeHtml(query.schoolName);
    const message = query.message
      ? escapeHtml(query.message).replace(/\r?\n/g, "<br>")
      : "No additional message was provided.";
    const safeSchoolName = query.schoolName.replace(/[\r\n]+/g, " ").trim();
    const subject = `Demo request from ${safeSchoolName}`;
    const html = wrapInShell(
      `Demo request from ${schoolName}`,
      "New Demo Request",
      `
      <h2>${schoolName}</h2>
      <div class="card">
        <table>
          <tr><td class="label">Name:</td><td class="value"><strong>${name}</strong></td></tr>
          <tr><td class="label">Email:</td><td class="value">${email}</td></tr>
          <tr><td class="label">Phone:</td><td class="value">${phone}</td></tr>
          <tr><td class="label">School:</td><td class="value">${schoolName}</td></tr>
        </table>
      </div>
      <div class="alert-box">
        ${message}
      </div>
      <p>Reply to this email to respond directly to ${name} about their demo request.</p>
      `
    );
    return { subject, html };
  },

  /**
   * Tells the super admin a school has paid for its ID cards
   */
  getIdCardOrderPaid(
    adminName: string,
    order: {
      schoolName: string;
      sessionName: string;
      type: "Virtual" | "Physical";
      adminCount: number;
      staffCount: number;
      studentCount: number;
      unitPrice: number;
      totalAmount: number;
      reference: string;
      link: string;
    }
  ): { subject: string; html: string } {
    const schoolName = escapeHtml(order.schoolName);
    const naira = (n: number) => `&#8358;${n.toLocaleString("en-NG")}`;
    const cards = order.adminCount + order.staffCount + order.studentCount;
    const subject = `${order.schoolName.replace(/[\r\n]+/g, " ").trim()} paid for ${cards} ${order.type.toLowerCase()} ID cards`;
    const html = wrapInShell(
      `ID card payment from ${schoolName}`,
      "ID Card Payment Received",
      `
      <h2>${schoolName}</h2>
      <p>Hello ${escapeHtml(adminName || "Admin")},</p>
      <p><strong>${schoolName}</strong> has paid for ${order.type.toLowerCase()} ID cards for the ${escapeHtml(order.sessionName)} session. Their downloads are now unlocked.</p>
      ${order.type === "Physical" ? `<div class="alert-box">These cards need to be printed and delivered.</div>` : ""}
      <div class="card">
        <table>
          <tr><td class="label">Type:</td><td class="value"><strong>${order.type}</strong></td></tr>
          <tr><td class="label">Admins:</td><td class="value">${order.adminCount}</td></tr>
          <tr><td class="label">Staff:</td><td class="value">${order.staffCount}</td></tr>
          <tr><td class="label">Students:</td><td class="value">${order.studentCount}</td></tr>
          <tr><td class="label">Price per card:</td><td class="value">${naira(order.unitPrice)}</td></tr>
          <tr><td class="label">Total paid:</td><td class="value"><strong>${naira(order.totalAmount)}</strong></td></tr>
          <tr><td class="label">Reference:</td><td class="value">${escapeHtml(order.reference)}</td></tr>
        </table>
      </div>
      <div style="text-align: center;">
        <a href="${escapeHtml(order.link)}" class="btn" target="_blank">Open the School's ID Cards</a>
      </div>
      `
    );
    return { subject, html };
  },

  /**
   * Tell a parent a new in-app message is waiting. The message itself is not included,
   * so private conversations stay in the app.
   */
  getNewMessage(details: {
    parentName: string;
    studentName: string;
    schoolName: string;
    senderName: string;
    senderTag: string;
    link: string;
  }): { subject: string; html: string } {
    const clean = (v: string) => v.replace(/[\r\n]+/g, " ").trim();
    const sender = escapeHtml(details.senderName);
    const tag = details.senderTag ? ` (${escapeHtml(details.senderTag)})` : "";
    const subject = `New message from ${clean(details.senderName)} at ${clean(details.schoolName)}`;
    const html = wrapInShell(
      `New message from ${sender}`,
      "New Message",
      `
      <h2>${escapeHtml(details.schoolName)}</h2>
      <p>Hello ${escapeHtml(details.parentName || "Parent")},</p>
      <p><strong>${sender}</strong>${tag} has sent a message about <strong>${escapeHtml(details.studentName)}</strong> on LeonEd.</p>
      <p>Sign in to ${escapeHtml(details.studentName)}'s LeonEd account to read it and reply.</p>
      <div style="text-align: center;">
        <a href="${escapeHtml(details.link)}" class="btn" target="_blank">Open Messages</a>
      </div>
      `
    );
    return { subject, html };
  },

  /**
   * Daily Attendance Notification Email (sent to the student's parent/guardian)
   */
  getAttendanceNotification(details: {
    parentName: string;
    studentName: string;
    schoolName: string;
    className: string;
    date: string;
    status: "Present" | "Absent" | "Late";
    remarks?: string;
    markedAt?: Date;
    event?: "checkIn" | "checkOut";
  }): { subject: string; html: string } {
    const parentName = escapeHtml(details.parentName || "Parent/Guardian");
    const studentName = escapeHtml(details.studentName);
    const schoolName = escapeHtml(details.schoolName);
    const className = escapeHtml(details.className || "N/A");
    const remarks = details.remarks ? escapeHtml(details.remarks) : "";
    const formattedDate = new Date(`${details.date}T00:00:00.000Z`).toLocaleDateString("en-GB", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
    const formattedTime = details.markedAt
      ? `${details.markedAt.toLocaleTimeString("en-GB", {
          hour: "numeric",
          minute: "2-digit",
          hour12: true,
          timeZone: ATTENDANCE_TIME_ZONE,
        })} (WAT)`
      : "";

    const statusCopy = {
      Present: { label: "Present", color: "#004b30", boxClass: "alert-box", message: `✓ ${studentName} was marked present at school today.` },
      Late: { label: "Late", color: "#b45309", boxClass: "alert-box-warning", message: `⚠ ${studentName} arrived late to school today.` },
      Absent: { label: "Absent", color: "#b91c1c", boxClass: "alert-box-warning", message: `⚠ ${studentName} was marked absent from school today.` },
    }[details.status];

    // Schools using check-in/check-out tell parents when their child arrived and left
    if (details.event === "checkIn") {
      statusCopy.message = details.status === "Late"
        ? `⚠ ${studentName} checked in late at school${formattedTime ? ` at ${formattedTime}` : ""}.`
        : `✓ ${studentName} checked in at school${formattedTime ? ` at ${formattedTime}` : ""}.`;
    } else if (details.event === "checkOut") {
      statusCopy.label = "Checked Out";
      statusCopy.color = "#b91c1c";
      statusCopy.boxClass = "alert-box-danger";
      statusCopy.message = `${studentName} checked out of school${formattedTime ? ` at ${formattedTime}` : ""}.`;
    }
    const timeLabel = details.event === "checkIn" ? "Checked In:" : details.event === "checkOut" ? "Checked Out:" : "Time Marked:";

    const safeStudentName = details.studentName.replace(/[\r\n]+/g, " ").trim();
    const safeSchoolName = details.schoolName.replace(/[\r\n]+/g, " ").trim();
    const subjectAction = details.event === "checkIn" ? "checked in" : details.event === "checkOut" ? "checked out" : `marked ${statusCopy.label}`;
    const subject = `Attendance: ${safeStudentName} ${subjectAction} — ${safeSchoolName}`;
    const loginUrl = `${resolveFrontendUrl()}/login`;

    const html = wrapInShell(
      escapeHtml(subject),
      `Daily Attendance Update`,
      `
      <h2>Attendance for ${formattedDate}</h2>
      <p>Dear <strong>${parentName}</strong>,</p>
      <p>This is an update on the attendance record for your child at <strong>${schoolName}</strong>.</p>

      <div class="${statusCopy.boxClass}">
        ${statusCopy.message}
      </div>

      <div class="card">
        <table>
          <tr>
            <td class="label">Student Name:</td>
            <td class="value">${studentName}</td>
          </tr>
          <tr>
            <td class="label">Class:</td>
            <td class="value">${className}</td>
          </tr>
          <tr>
            <td class="label">Date:</td>
            <td class="value">${formattedDate}</td>
          </tr>
          <tr>
            <td class="label">Status:</td>
            <td class="value" style="color: ${statusCopy.color};"><strong>${statusCopy.label}</strong></td>
          </tr>
          ${formattedTime ? `<tr>
            <td class="label">${timeLabel}</td>
            <td class="value">${formattedTime}</td>
          </tr>` : ""}
          ${remarks ? `<tr>
            <td class="label">Remarks:</td>
            <td class="value">${remarks}</td>
          </tr>` : ""}
        </table>
      </div>

      <p>If you have any questions about this record, please contact the school directly.</p>

      <div style="text-align: center;">
        <a href="${loginUrl}" class="btn" target="_blank">View Attendance History</a>
      </div>
      `
    );
    return { subject, html };
  }
};
