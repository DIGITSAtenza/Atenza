# Semester enrollment

## Sub-features

Create a period, enroll and update one student, reject overlaps and verify student restrictions.

## How to get to it (user POV)

On isolated staging open **Admin** or `/admin` → **Semesters and enrollment**. Use an active organization administrator and a synthetic student in the same organization.

## Driving it with Playwright

Click `getByText('Semesters and enrollment', {exact:true})`. Expand **New semester** if collapsed. Use **Academic year starts in**, **Term**, **Start date**, **End date**, then **Create semester** for an unused period. Try another term with overlapping dates; expect an overlap message and an unchanged period count. Choose **Academic period** and **Student**; set **Enrolled from** and **Last enrolled day**, then **Enroll student**. Reload and reselect the same period and student. Verify one added enrollment and the saved dates. Shorten the last day, **Update enrollment**, reload and verify the count did not increase. In the student's separate context `/admin` must not expose these controls.

## Gotchas

Requires the staging finance flag and migration 026. The synthetic local desk cannot provision a semester. Missing enrollment fixtures or a shared semester without permission to change it blocks this journey.
