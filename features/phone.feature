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

  Scenario Outline: Autocorrect cannot take back printed letters
    The keyboard may swap the word for a shorter or longer one as it commits it.
    The printed letters stay, and the space that was typed still prints.

    Given Morton is in a new room on a desktop
    And Krum is in the room on a phone
    When Krum taps the sheet and starts a word "<typed>" on the phone keyboard
    And the phone keyboard corrects the word to "<corrected> " as Krum presses space
    Then the sheet reads "<typed> "

    Examples:
      | typed  | corrected |
      | teh    | the       |
      | helllo | hello     |
      | teh    | there     |

  Scenario: Punctuation after an autocorrected word still prints
    Given Morton is in a new room on a desktop
    And Krum is in the room on a phone
    When Krum taps the sheet and starts a word "dont" on the phone keyboard
    And the phone keyboard corrects the word to "don't." as Krum presses "."
    Then the sheet reads "dont."

  Scenario: The keyboard does not push the sheet out of view
    Safari and in-app browsers (opening a link from X, for example) don't
    shrink the page for the on-screen keyboard: it covers the bottom half and
    the page is panned up. The header and the line being typed stay in view.

    Given Morton is in a new room on a desktop
    And Krum is in the room on a phone
    When Morton types a long letter of 30 lines
    And Krum taps the sheet and the keyboard covers the bottom half of the screen
    And Krum taps the sheet and types "still here"
    Then Krum sees the header and the line being typed above the keyboard

  Scenario: Resizing the window does not lose your place
    Given Morton is in a new room on a desktop
    When Morton types a long letter of 30 lines
    And Morton scrolls back to the top of the sheet
    And Morton makes the window shorter
    Then Morton still sees the top of the sheet
