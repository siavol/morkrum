Feature: Typing from a phone
  On a phone the on-screen keyboard appears when you tap the sheet.

  Scenario: Typing from a phone
    Given Morton is in a new room on a desktop
    And Krum is in the room on a phone
    When Krum taps the sheet and types "from my phone"
    Then Morton and Krum see the same sheet
    And the sheet reads "from my phone"

  Scenario: Letters print as you type on a phone keyboard that composes words
    Phone keyboards like Gboard hold a word "in composition" until you press
    space or Enter. Each letter must still print the moment it is pressed.

    Given Morton is in a new room on a desktop
    And Krum is in the room on a phone
    When Krum taps the sheet and starts a word "hello" on the phone keyboard
    Then Morton sees the sheet "hello" before Krum finishes the word
    When Krum finishes the word with a space
    Then the sheet reads "hello "

  Scenario: Autocorrect cannot take back printed letters
    Given Morton is in a new room on a desktop
    And Krum is in the room on a phone
    When Krum taps the sheet and starts a word "teh" on the phone keyboard
    And the phone keyboard corrects the word to "the "
    Then the sheet reads "teh "
