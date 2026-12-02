import React from "react";
import GovernmentLayout from "../government/GovernmentLayout";

export function AdminLayout({ children, title, subtitle }) {
  return (
    <GovernmentLayout title={title} subtitle={subtitle}>
      {children}
    </GovernmentLayout>
  );
}

export default AdminLayout;
