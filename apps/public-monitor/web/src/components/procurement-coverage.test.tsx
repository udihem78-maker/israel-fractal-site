import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProcurementCoverage } from "./procurement-coverage";

describe("unverified procurement coverage", () => {
  it("labels the manual investigation without implying imported records or zero activity", () => {
    render(<ProcurementCoverage />);
    const section = screen.getByTestId("procurement-coverage");
    expect(section).toHaveTextContent("מקור שנבדק, לא מחובר");
    expect(section).toHaveTextContent("23.11.2026");
    expect(section).toHaveTextContent("16.2.2021");
    expect(section).toHaveTextContent("לא ידוע — אין לפרש זאת כאפס");
    expect(section).toHaveTextContent("אין איסוף אוטומטי מתוזמן");
    expect(section).toHaveTextContent("לא יובאו פרטי ספקים או מידע אישי");
    expect(screen.getByRole("link", { name: /המקור הרשמי/ })).toHaveAttribute(
      "href", "https://data.gov.il/dataset/exemptions/resource/65c8fced-c50c-400e-94fb-ef1a208c43e5",
    );
  });
});
