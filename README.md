# Jewellery Production Management System

A web-based application designed to manage and monitor jewellery production activities, track gold usage, calculate production losses, and maintain records across multiple branches.

## Overview

The Jewellery Production Management System helps jewellery businesses maintain production records digitally. It provides a centralized interface for tracking issued gold, received gold, weight differences, and production loss.

## Features

- **Dashboard:** View production records and important statistics.
- **Production Entry:** Record gold issue and received weights.
- **Gold Purity Management:** Support for different gold purity levels.
- **Loss Calculation:** Calculate production weight loss and loss amounts.
- **Branch Management:** Manage production activities across multiple branches.
- **History Management:** View and track previous production records.
- **PDF Reports:** Generate production reports.
- **Admin Controls:** Manage administrative operations.
- **Session Management:** Manage user sessions and authentication.

## Technology Stack

**Frontend**
- HTML5
- CSS3
- JavaScript

**Backend**
- Node.js
- Express.js

**Database and Cloud Services**
- Firebase Firestore
- Firebase Authentication / custom authentication integration

**Deployment**
- Netlify

## Project Structure

```text
Jewellery-Production-Management-System/
│
├── css/
│   ├── components.css
│   └── style.css
│
├── js/
│   ├── admin.js
│   ├── api.js
│   ├── app.js
│   ├── config.js
│   ├── dashboard.js
│   ├── deleteModal.js
│   ├── entryForm.js
│   ├── history.js
│   ├── pdfReport.js
│   └── receivedModal.js
│
├── _headers
├── index.html
├── .gitignore
└── README.md
```

## Application Modules

1. Dashboard and production overview
2. Gold issue and received entry management
3. Gold purity and weight tracking
4. Production loss calculation
5. Branch-based operations
6. Production history
7. PDF report generation
8. Administrative management

## Installation

Clone the repository:

```bash
git clone https://github.com/malvii-vikas-06/Jewellery-Production-Management-System.git
```

Open the project folder:

```bash
cd Jewellery-Production-Management-System
```

Open `index.html` using a local development server.

**Note:** This repository contains the frontend source code only. The complete application requires the separately maintained backend, Firebase configuration, and authentication files.

## Security

- Private environment files and credentials should never be committed.
- Authentication and authorization must be validated securely.
- Firebase Firestore Security Rules should restrict unauthorized access.
- API secrets must remain on the backend.

## Project Purpose

This project was developed as an academic and practical software development project to simplify jewellery production tracking, improve record management, and reduce manual calculation work.

## Author

**Vikas Malviya**

GitHub: [@malvii-vikas-06](https://github.com/malvii-vikas-06)

---

*Jewellery Production Management System – Digitalizing Jewellery Production Operations..*