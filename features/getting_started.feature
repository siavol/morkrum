Feature: Getting started
  A first-time visitor should understand what to do without asking:
  start a sheet, share its link, and type together.

  Scenario: The home page explains how it works
    Given a visitor opens the home page
    Then visitor reads "Start a sheet."
    And visitor reads "Share the link"
    And visitor reads "Type together."
    And visitor reads "A sheet stays for 30 days after the last keystroke"

  Scenario: Alone in a room, you are told to share the link
    Given Morton is in a new room
    Then Morton reads "You're the only one on the line."

  Scenario: With company, you are told to just type
    Given Morton and Krum are in a new room
    Then Krum reads "Just start typing."

  Scenario: The hint goes away once the sheet has letters
    Given Morton and Krum are in a new room
    When Morton types "hi"
    Then Morton no longer sees a hint
    And Krum no longer sees a hint
