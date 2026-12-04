Feature: Typing from a phone
  On a phone the on-screen keyboard appears when you tap the sheet.

  Scenario: Typing from a phone
    Given Morton is in a new room on a desktop
    And Krum is in the room on a phone
    When Krum taps the sheet and types "from my phone"
    Then Morton and Krum see the same sheet
    And the sheet reads "from my phone"
