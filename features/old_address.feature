Feature: The old address
  Morkrum used to live at morkrum.siavol.workers.dev and now lives at
  morkrum.storks.cloud. Old links (in tweets, in bookmarks) still work:
  the page opens on the new address. A tab left open on the old address
  keeps working too.

  Scenario Outline: A page on the old address opens on the new one
    When someone opens "<page>" on the old address
    Then they are sent to "https://morkrum.storks.cloud<page>"

    Examples:
      | page                         |
      | /                            |
      | /r/blue-otter-42             |
      | /r/blue-otter-42?from=tweet  |
      | /stats                       |
      | /admin                       |

  Scenario: A tab left open on the old address stays connected
    When a tab on the old address connects to the room "blue-otter-42"
    Then the connection opens

  Scenario: The stats behind the page still answer on the old address
    When someone opens "/api/stats" on the old address
    Then it is not sent anywhere else

  Scenario: The checks after a deploy can stay on the old address
    When the checks after a deploy open "/" on the old address
    Then it is not sent anywhere else
