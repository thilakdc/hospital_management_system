"""Streamlit Dashboard for the Smart Hospital Crowd Management System."""

import hashlib
import os
import uuid
import pandas as pd
import plotly.express as px
import streamlit as st

from hospital_system import (
    CapacityExceededError,
    CrowdPredictor,
    DoubleBookingError,
    EmergencyPatient,
    Hospital,
    Patient,
)

st.set_page_config(
    page_title="MedFlow Command · Smart Hospital Crowd Management",
    layout="wide",
)

CROWD_COLORS = {
    "Low": "#16A34A",
    "Moderate": "#D97706",
    "High": "#DC2626",
}


@st.cache_resource
def get_hospital() -> Hospital:
    return Hospital(db_path="hospital_crowd.db")


hospital = get_hospital()
predictor = CrowdPredictor(hospital.db)

st.sidebar.title("MedFlow Command")
page = st.sidebar.radio(
    "Navigation",
    [
        "Crowd Monitoring Dashboard",
        "Patient Registration",
        "Live Queue Display",
        "Appointment Booking",
        "Emergency Management",
        "Doctor & Bed Availability",
        "Reports & Analytics",
    ],
)

if "admin_authenticated" not in st.session_state:
    st.session_state["admin_authenticated"] = False

with st.sidebar.expander("Admin Login"):
    configured_passcode = os.environ.get("HOSPITAL_ADMIN_PASSCODE", "")
    pass_input = st.text_input("Admin Passcode", type="password")
    if st.button("Sign In"):
        if configured_passcode and hashlib.sha256(pass_input.encode()).hexdigest() == hashlib.sha256(configured_passcode.encode()).hexdigest():
            st.session_state["admin_authenticated"] = True
            st.success("Authenticated as Hospital Admin.")
        elif not configured_passcode and len(pass_input) >= 6:
            st.session_state["admin_authenticated"] = True
            st.success("First-run Admin session active.")
        else:
            st.error("Invalid passcode (or set HOSPITAL_ADMIN_PASSCODE env var).")

if page == "Crowd Monitoring Dashboard":
    st.title("Hospital Crowd Monitoring Dashboard")
    summary = hospital.reports.get_admin_summary()
    c1, c2, c3, c4, c5, c6 = st.columns(6)
    c1.metric("Registered Patients", summary["total_patients"])
    c2.metric("Waiting Queue", summary["waiting_patients"])
    c3.metric("In Treatment", summary["treating_patients"])
    c4.metric("Available Doctors", summary["available_doctors"])
    c5.metric("Active Emergencies", summary["active_emergencies"])
    c6.metric("Avg Wait (min)", summary["avg_wait_minutes"])

    loads = hospital.crowd_monitor.get_department_loads()
    df_loads = pd.DataFrame(loads)
    if not df_loads.empty:
        fig = px.bar(
            df_loads,
            x="name",
            y="utilization_pct",
            color="crowd_level",
            color_discrete_map=CROWD_COLORS,
            title="Real-Time Department Crowd Utilization (%)",
        )
        st.plotly_chart(fig, use_container_width=True)
        st.dataframe(df_loads, use_container_width=True)

elif page == "Patient Registration":
    st.title("Patient Registration & Auto-Token Issue")
    with st.form("register_patient"):
        name = st.text_input("Full Name")
        age = st.number_input("Age", min_value=0, max_value=130, value=34)
        gender = st.selectbox("Gender", ["Female", "Male", "Other"])
        phone = st.text_input("Phone")
        blood = st.selectbox("Blood Group", ["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"])
        dept = st.selectbox("Department", ["DEPT-GEN", "DEPT-FTK", "DEPT-CRD", "DEPT-PED", "DEPT-ORT", "DEPT-EMG"])
        triage = st.selectbox("Triage Category", ["Normal", "Urgent", "Emergency"])
        history = st.text_area("Medical History")
        submitted = st.form_submit_button("Register & Issue Queue Token")
        if submitted and name:
            pid = f"PAT-{uuid.uuid4().hex[:6].upper()}"
            try:
                if triage == "Emergency":
                    p = EmergencyPatient(pid, name, int(age), gender, phone, blood, dept, 4, "CODE-RED", history or "Acute intake")
                else:
                    p = Patient(pid, name, int(age), gender, phone, blood, dept, triage, history)
                res = hospital.register_patient(p)
                st.success(f"Registered {pid} · Queue Token: {res['token']['token_number']} (Est. wait {res['token']['estimated_wait_minutes']}m)")
            except CapacityExceededError as exc:
                alt = hospital.crowd_monitor.suggest_less_crowded_department(dept)
                st.error(f"{exc} Suggested alternative: {alt['name'] if alt else 'None available'}")

elif page == "Live Queue Display":
    st.title("Live Priority Queue")
    if st.button("Call Next Highest-Priority Patient"):
        called = hospital.queue_manager.call_next_patient()
        if called:
            st.info(f"Now Serving: {called['token_number']} ({called['priority_label']})")
        else:
            st.warning("Queue is currently empty.")
    with hospital.db.connection() as conn:
        q_df = pd.read_sql_query(
            "SELECT token_number, patient_id, department_id, priority_label, status, estimated_wait_minutes, issued_at FROM QueueTokens ORDER BY priority_rank ASC, issued_at ASC",
            conn,
        )
    st.dataframe(q_df, use_container_width=True)

elif page == "Appointment Booking":
    st.title("Appointment Booking & Conflict Guard")
    with st.form("book_appt"):
        pid = st.text_input("Patient ID")
        doc = st.selectbox("Doctor", ["DOC-102", "DOC-201", "DOC-202", "DOC-301", "DOC-302", "DOC-401", "DOC-501"])
        dept = st.selectbox("Department", ["DEPT-GEN", "DEPT-FTK", "DEPT-CRD", "DEPT-PED", "DEPT-ORT"])
        date_str = st.date_input("Date").isoformat()
        slot = st.selectbox("Time Slot", ["09:00", "09:30", "10:00", "10:30", "11:00", "14:00", "15:00"])
        reason = st.text_input("Visit Reason")
        if st.form_submit_button("Book Slot") and pid:
            try:
                appt_id = hospital.book_appointment(pid, doc, dept, date_str, slot, reason or "Consultation")
                st.success(f"Confirmed Appointment {appt_id}")
            except DoubleBookingError as exc:
                st.error(str(exc))

elif page == "Emergency Management":
    st.title("Emergency Triage & Critical Priority")
    with hospital.db.connection() as conn:
        emg_df = pd.read_sql_query("SELECT * FROM EmergencyRecords ORDER BY created_at DESC", conn)
    st.dataframe(emg_df, use_container_width=True)

elif page == "Doctor & Bed Availability":
    st.title("Doctors, Nurses & Bed Utilization")
    with hospital.db.connection() as conn:
        docs_df = pd.read_sql_query("SELECT * FROM Doctors", conn)
        beds_df = pd.read_sql_query("SELECT * FROM Beds", conn)
    st.subheader("Doctors")
    st.dataframe(docs_df, use_container_width=True)
    st.subheader("Beds & Equipment")
    st.dataframe(beds_df, use_container_width=True)

elif page == "Reports & Analytics":
    st.title("Peak Hour Predictions & Staff Allocation")
    forecast = pd.DataFrame(predictor.predict_hourly_demand())
    if not forecast.empty:
        fig = px.line(forecast, x="hour", y=["historical_avg", "predicted_arrivals"], title="Hourly Arrivals vs Predicted Peak Demand")
        st.plotly_chart(fig, use_container_width=True)
    recs = predictor.recommend_staff_allocation()
    st.subheader("Staff Reallocation Recommendations")
    st.write(recs if recs else "All departments operating within target wait thresholds.")
